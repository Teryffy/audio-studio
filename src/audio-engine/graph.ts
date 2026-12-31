import { findAutoEqProfile } from '@/dsp/autoeq';
import { mapToWebAudioFilterType } from '@/dsp/biquadMath';
import type { DspConfig, MeterSnapshot, ReverbSpace } from '@/dsp/types';
import type { OffscreenRecordingPayload } from '@/services/messages';
import { clamp, dbToLinear, MAX_EQ_BANDS, MAX_FREQ, MIN_FREQ, normToFreq } from '@/utils/math';
import { getReverbImpulse } from './reverbIr';

interface WorkletMeterPayload {
  peakL: number;
  peakR: number;
  limiterReductionDb: number;
  lufs: number;
}

const FFT_BARS = 96;
const WAVE_POINTS = 128;

/**
 * Full real-time Web Audio API + AudioWorklet DSP signal chain for a single captured tab.
 *
 * Signal flow:
 *   MediaStreamSource
 *     ├─► bypassDryGain ─────────────────────────────────────────────┐
 *     └─► preampGain                                                 │
 *           → AutoEQ Headphone Correction (preamp + biquads)         │
 *           → Voice Enhancer (HPF + Dialogue + Presence + Clarity + Air)
 *           → Bass Processor (Sub-Bass + Bass + Punch)               │
 *           → AirPods Acoustic Voicing (Transparency/Adaptive/ANC)   │
 *           → Parametric EQ (up to 32 dynamic BiquadFilterNodes)     │
 *           → Parallel Compressor (Dry/Wet + Makeup Gain)            │
 *           → AudioWorklet (NR + Pitch Shifter + Warmth + M/S        │
 *               Stereo Width + Loudness Normalizer + Brickwall Limiter)
 *           → 3D Room / Convolver Reverb (Parallel Dry/Wet)          │
 *           → Lip-Sync DelayNode (0–500 ms)                          │
 *           → Conversation Awareness Auto-Ducking (-15 dB mic VAD)   │
 *           → Stereo L/R Balance (StereoPannerNode)                  │
 *           → outputGain → tabVolumeGain (0–300%) ───────────────────┤
 *                                                                    ▼
 *                                                              masterSum
 *                                                                 ├─► AnalyserNode (FFT + Scope)
 *                                                                 ├─► RecordDest (MediaRecorder)
 *                                                                 └─► AudioContext.destination
 */
export class AudioStudioGraph {
  readonly ctx: AudioContext;
  private readonly stream: MediaStream;
  private readonly source: MediaStreamAudioSourceNode;

  private readonly bypassDryGain: GainNode;
  private readonly activeWetGain: GainNode;
  private readonly preampGain: GainNode;

  // Headphone AutoEQ dynamic chain
  private readonly autoEqPreamp: GainNode;
  private readonly autoEqOutput: GainNode;
  private autoEqNodes: BiquadFilterNode[] = [];
  private activeAutoEqKey = '';

  // Voice Enhancer nodes
  private readonly voiceHpf: BiquadFilterNode;
  private readonly voiceDialogue: BiquadFilterNode;
  private readonly voicePresence: BiquadFilterNode;
  private readonly voiceClarity: BiquadFilterNode;
  private readonly voiceAir: BiquadFilterNode;

  // Bass Processor nodes
  private readonly bassSub: BiquadFilterNode;
  private readonly bassBody: BiquadFilterNode;
  private readonly bassPunch: BiquadFilterNode;

  // AirPods Acoustic Voicing & Conversation Awareness ducking
  private readonly airpodsLow: BiquadFilterNode;
  private readonly airpodsMid: BiquadFilterNode;
  private readonly airpodsHigh: BiquadFilterNode;
  private readonly conversationDuckGain: GainNode;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micFilter: BiquadFilterNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micBuf: Float32Array<ArrayBuffer> | null = null;
  private micTimer: number | null = null;
  private micLoading = false;
  private lastVoiceMs = 0;
  private conversationEnabled = false;

  // Parametric EQ dynamic chain anchor points
  private readonly eqInput: GainNode;
  private readonly eqOutput: GainNode;
  private eqNodes: BiquadFilterNode[] = [];

  // Parallel Compressor nodes
  private readonly compDryGain: GainNode;
  private readonly compWetGain: GainNode;
  private readonly compMakeupGain: GainNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly compSum: GainNode;

  // AudioWorklet (NR, Pitch Shifter, Stereo M/S, Warmth, Loudness, Brickwall Limiter)
  private worklet: AudioWorkletNode | null = null;
  private readonly fallbackLimiter: DynamicsCompressorNode;

  // 3D Space / Convolver Reverb (parallel Dry/Wet)
  private readonly reverbInput: GainNode;
  private readonly reverbDryGain: GainNode;
  private readonly reverbWetGain: GainNode;
  private readonly convolver: ConvolverNode;
  private readonly reverbSum: GainNode;
  private activeReverbSpace: ReverbSpace | null = null;

  // Lip-Sync Audio Delay (0–500 ms)
  private readonly delayNode: DelayNode;

  // Stereo L/R Balance + Master Output + Tab Mixer Volume (0–300%)
  private readonly balancePanner: StereoPannerNode;
  private readonly outputGain: GainNode;
  private readonly tabVolumeGain: GainNode;
  private readonly masterSum: GainNode;

  // Live 60 FPS Analyser + Post-DSP Recorder
  private readonly analyser: AnalyserNode;
  private readonly fftBuf: Float32Array<ArrayBuffer>;
  private readonly waveBuf: Float32Array<ArrayBuffer>;
  private readonly recordDest: MediaStreamAudioDestinationNode;
  private recorder: MediaRecorder | null = null;
  private recordChunks: Blob[] = [];
  private recordStartedAt = 0;

  private workletMeters: WorkletMeterPayload = {
    peakL: 0,
    peakR: 0,
    limiterReductionDb: 0,
    lufs: -60,
  };

  private constructor(ctx: AudioContext, stream: MediaStream, worklet: AudioWorkletNode | null) {
    this.ctx = ctx;
    this.stream = stream;
    this.worklet = worklet;

    this.source = ctx.createMediaStreamSource(stream);
    this.bypassDryGain = ctx.createGain();
    this.activeWetGain = ctx.createGain();
    this.preampGain = ctx.createGain();

    this.autoEqPreamp = ctx.createGain();
    this.autoEqOutput = ctx.createGain();

    // Voice Enhancer
    this.voiceHpf = ctx.createBiquadFilter();
    this.voiceHpf.type = 'highpass';
    this.voiceHpf.frequency.value = 20;
    this.voiceHpf.Q.value = 0.71;

    this.voiceDialogue = ctx.createBiquadFilter();
    this.voiceDialogue.type = 'peaking';
    this.voiceDialogue.frequency.value = 1850;
    this.voiceDialogue.Q.value = 1.05;

    this.voicePresence = ctx.createBiquadFilter();
    this.voicePresence.type = 'peaking';
    this.voicePresence.frequency.value = 3400;
    this.voicePresence.Q.value = 1.25;

    this.voiceClarity = ctx.createBiquadFilter();
    this.voiceClarity.type = 'peaking';
    this.voiceClarity.frequency.value = 5800;
    this.voiceClarity.Q.value = 1.3;

    this.voiceAir = ctx.createBiquadFilter();
    this.voiceAir.type = 'highshelf';
    this.voiceAir.frequency.value = 11_000;

    // Bass Processor
    this.bassSub = ctx.createBiquadFilter();
    this.bassSub.type = 'lowshelf';
    this.bassSub.frequency.value = 46;

    this.bassBody = ctx.createBiquadFilter();
    this.bassBody.type = 'peaking';
    this.bassBody.frequency.value = 92;
    this.bassBody.Q.value = 0.95;

    this.bassPunch = ctx.createBiquadFilter();
    this.bassPunch.type = 'peaking';
    this.bassPunch.frequency.value = 150;
    this.bassPunch.Q.value = 1.45;

    // AirPods DSP voicing
    this.airpodsLow = ctx.createBiquadFilter();
    this.airpodsLow.type = 'lowshelf';
    this.airpodsLow.frequency.value = 110;

    this.airpodsMid = ctx.createBiquadFilter();
    this.airpodsMid.type = 'peaking';
    this.airpodsMid.frequency.value = 2400;
    this.airpodsMid.Q.value = 0.95;

    this.airpodsHigh = ctx.createBiquadFilter();
    this.airpodsHigh.type = 'highshelf';
    this.airpodsHigh.frequency.value = 9800;

    this.eqInput = ctx.createGain();
    this.eqOutput = ctx.createGain();

    // Parallel Compressor
    this.compDryGain = ctx.createGain();
    this.compWetGain = ctx.createGain();
    this.compMakeupGain = ctx.createGain();
    this.compressor = ctx.createDynamicsCompressor();
    this.compSum = ctx.createGain();

    // Fallback limiter (only wired if AudioWorklet is unavailable)
    this.fallbackLimiter = ctx.createDynamicsCompressor();
    this.fallbackLimiter.threshold.value = -0.5;
    this.fallbackLimiter.knee.value = 0;
    this.fallbackLimiter.ratio.value = 20;
    this.fallbackLimiter.attack.value = 0.001;
    this.fallbackLimiter.release.value = 0.08;

    // 3D Reverb (ConvolverNode)
    this.reverbInput = ctx.createGain();
    this.reverbDryGain = ctx.createGain();
    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.value = 0;
    this.convolver = ctx.createConvolver();
    this.reverbSum = ctx.createGain();

    // Lip-sync Delay (up to 1.0 s buffer)
    this.delayNode = ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0;

    this.conversationDuckGain = ctx.createGain();
    this.conversationDuckGain.gain.value = 1;

    this.balancePanner = ctx.createStereoPanner();
    this.balancePanner.pan.value = 0;

    this.outputGain = ctx.createGain();
    this.tabVolumeGain = ctx.createGain();
    this.masterSum = ctx.createGain();

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;
    this.analyser.minDecibels = -96;
    this.analyser.maxDecibels = -6;

    this.fftBuf = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
    this.waveBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.recordDest = ctx.createMediaStreamDestination();

    // Wire static backbone
    this.source.connect(this.bypassDryGain);
    this.bypassDryGain.connect(this.masterSum);

    this.source.connect(this.preampGain);
    this.preampGain.connect(this.autoEqPreamp);
    this.autoEqPreamp.connect(this.autoEqOutput);

    this.autoEqOutput
      .connect(this.voiceHpf)
      .connect(this.voiceDialogue)
      .connect(this.voicePresence)
      .connect(this.voiceClarity)
      .connect(this.voiceAir)
      .connect(this.bassSub)
      .connect(this.bassBody)
      .connect(this.bassPunch)
      .connect(this.airpodsLow)
      .connect(this.airpodsMid)
      .connect(this.airpodsHigh)
      .connect(this.eqInput);

    // Default direct link inside EQ stage until bands are applied
    this.eqInput.connect(this.eqOutput);

    // Parallel compressor split
    this.eqOutput.connect(this.compDryGain);
    this.compDryGain.connect(this.compSum);

    this.eqOutput.connect(this.compressor);
    this.compressor.connect(this.compMakeupGain);
    this.compMakeupGain.connect(this.compWetGain);
    this.compWetGain.connect(this.compSum);

    if (this.worklet) {
      this.compSum.connect(this.worklet);
      this.worklet.connect(this.reverbInput);
      this.worklet.port.onmessage = (event: MessageEvent<WorkletMeterPayload>) => {
        this.workletMeters = event.data;
      };
    } else {
      this.compSum.connect(this.fallbackLimiter);
      this.fallbackLimiter.connect(this.reverbInput);
    }

    // Parallel 3D Reverb split
    this.reverbInput.connect(this.reverbDryGain);
    this.reverbDryGain.connect(this.reverbSum);

    this.reverbInput.connect(this.convolver);
    this.convolver.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.reverbSum);

    // Delay -> Conversation Duck -> L/R Balance -> Output -> Tab Volume -> Wet Sum
    this.reverbSum
      .connect(this.delayNode)
      .connect(this.conversationDuckGain)
      .connect(this.balancePanner)
      .connect(this.outputGain)
      .connect(this.tabVolumeGain)
      .connect(this.activeWetGain)
      .connect(this.masterSum);

    this.masterSum.connect(this.analyser);
    this.masterSum.connect(this.recordDest);
    this.masterSum.connect(ctx.destination);
  }

  static async create(stream: MediaStream, initialConfig: DspConfig): Promise<AudioStudioGraph> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') await ctx.resume();

    let worklet: AudioWorkletNode | null = null;
    try {
      const workletUrl = chrome.runtime.getURL('worklets/dsp-processor.js');
      await ctx.audioWorklet.addModule(workletUrl);
      worklet = new AudioWorkletNode(ctx, 'audio-studio-dsp', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
    } catch (error) {
      console.warn('[Pulse+] AudioWorklet unavailable, using native fallback:', error);
    }

    const graph = new AudioStudioGraph(ctx, stream, worklet);
    graph.applyConfig(initialConfig);
    return graph;
  }

  private smooth(param: AudioParam, value: number, tc = 0.015): void {
    const now = this.ctx.currentTime;
    param.setTargetAtTime(value, now, tc);
  }

  applyConfig(config: DspConfig): void {
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }

    // 1. Click-free master bypass crossfade
    this.smooth(this.bypassDryGain.gain, config.bypassed ? 1 : 0, 0.01);
    this.smooth(this.activeWetGain.gain, config.bypassed ? 0 : 1, 0.01);

    // 2. Preamp, Output, Per-Tab Mixer Volume (0–300%) & Stereo Balance (-1..+1)
    this.smooth(this.preampGain.gain, dbToLinear(clamp(config.preampDb, -18, 18)));
    this.smooth(this.outputGain.gain, dbToLinear(clamp(config.outputGainDb, -18, 12)));
    this.smooth(this.tabVolumeGain.gain, clamp(config.volumePct, 0, 300) / 100);
    this.smooth(this.balancePanner.pan, clamp(config.balance, -1, 1));

    // 2b. Headphone AutoEQ correction stage
    this.applyAutoEq(config);

    // 3. Voice Enhancer
    const vOn = config.voice.enabled;
    this.smooth(this.voiceHpf.frequency, vOn ? 20 + (config.voice.clarity / 100) * 85 : 20);
    this.smooth(this.voiceDialogue.gain, vOn ? (config.voice.dialogueBoost / 100) * 10 : 0);
    this.smooth(this.voicePresence.gain, vOn ? (config.voice.presence / 100) * 9 : 0);
    this.smooth(this.voiceClarity.gain, vOn ? (config.voice.clarity / 100) * 7 : 0);
    this.smooth(this.voiceAir.gain, vOn ? (config.voice.air / 100) * 9 : 0);

    // 4. Bass Processor
    const bOn = config.bass.enabled;
    this.smooth(this.bassSub.gain, bOn ? (config.bass.subBass / 100) * 12 : 0);
    this.smooth(this.bassBody.gain, bOn ? (config.bass.bass / 100) * 11 : 0);
    this.smooth(this.bassPunch.gain, bOn ? (config.bass.punch / 100) * 8 : 0);

    // 4b. AirPods DSP Acoustic Voicing & Conversation Awareness
    const ap = config.airpods;
    switch (ap.noiseMode) {
      case 'transparency':
        this.smooth(this.airpodsLow.frequency, 140);
        this.smooth(this.airpodsLow.gain, -2.5);
        this.smooth(this.airpodsMid.frequency, 2600);
        this.smooth(this.airpodsMid.gain, 3.2);
        this.smooth(this.airpodsHigh.frequency, 9500);
        this.smooth(this.airpodsHigh.gain, 2.8);
        break;
      case 'adaptive':
        this.smooth(this.airpodsLow.frequency, 110);
        this.smooth(this.airpodsLow.gain, -1.0);
        this.smooth(this.airpodsMid.frequency, 2200);
        this.smooth(this.airpodsMid.gain, 1.8);
        this.smooth(this.airpodsHigh.frequency, 10500);
        this.smooth(this.airpodsHigh.gain, 1.2);
        break;
      case 'anc':
        this.smooth(this.airpodsLow.frequency, 85);
        this.smooth(this.airpodsLow.gain, 2.8);
        this.smooth(this.airpodsMid.frequency, 420);
        this.smooth(this.airpodsMid.gain, -1.5);
        this.smooth(this.airpodsHigh.frequency, 8500);
        this.smooth(this.airpodsHigh.gain, 1.4);
        break;
      default:
        this.smooth(this.airpodsLow.gain, 0);
        this.smooth(this.airpodsMid.gain, 0);
        this.smooth(this.airpodsHigh.gain, 0);
        break;
    }

    if (ap.conversationAwareness !== this.conversationEnabled) {
      this.conversationEnabled = ap.conversationAwareness;
      if (ap.conversationAwareness) {
        void this.startMicVad();
      } else {
        this.stopMicVad();
      }
    }

    // 5. Parametric EQ (up to 32 bands)
    this.applyEqBands(config);

    // 6. Parallel Compressor
    const c = config.compressor;
    if (c.enabled) {
      const wet = clamp(c.dryWet, 0, 100) / 100;
      this.smooth(this.compDryGain.gain, 1 - wet);
      this.smooth(this.compWetGain.gain, wet);
      this.smooth(this.compressor.threshold, clamp(c.threshold, -60, 0));
      this.smooth(this.compressor.ratio, clamp(c.ratio, 1, 20));
      this.smooth(this.compressor.attack, clamp(c.attack, 0.5, 200) / 1000);
      this.smooth(this.compressor.release, clamp(c.release, 20, 1000) / 1000);
      this.smooth(this.compressor.knee, clamp(c.knee, 0, 40));
      this.smooth(this.compMakeupGain.gain, dbToLinear(clamp(c.makeupGain, -12, 24)));
    } else {
      this.smooth(this.compDryGain.gain, 1);
      this.smooth(this.compWetGain.gain, 0);
    }

    // 7. AudioWorklet parameters (NR, Pitch Shifter, Warmth, Stereo M/S, Loudness, Limiter)
    if (this.worklet) {
      const setWorklet = (name: string, val: number) => {
        const param = this.worklet?.parameters.get(name);
        if (param) this.smooth(param, val, 0.02);
      };
      setWorklet('warmth', bOn ? clamp(config.bass.warmth, 0, 100) / 100 : 0);
      setWorklet('noiseReduction', vOn ? clamp(config.voice.noiseReduction, 0, 100) / 100 : 0);
      setWorklet('stereoWidth', config.stereo.enabled ? clamp(config.stereo.width, 0, 2) : 1);
      setWorklet('loudnessEnabled', config.loudness.enabled ? 1 : 0);
      setWorklet('targetLufs', clamp(config.loudness.targetLufs, -24, -9));
      setWorklet('limiterEnabled', config.limiter.enabled ? 1 : 0);
      setWorklet('limiterCeilingDb', clamp(config.limiter.ceiling, -6, -0.05));
      setWorklet('limiterReleaseMs', clamp(config.limiter.release, 15, 400));
      setWorklet(
        'pitchSemitones',
        config.pitch.enabled ? clamp(config.pitch.semitones, -12, 12) : 0,
      );
    } else {
      this.smooth(
        this.fallbackLimiter.threshold,
        config.limiter.enabled ? clamp(config.limiter.ceiling, -6, -0.1) : 0,
      );
      this.smooth(this.fallbackLimiter.ratio, config.limiter.enabled ? 20 : 1);
    }

    // 8. 3D Space / Convolver Reverb
    if (config.reverb.enabled && config.reverb.wet > 0) {
      if (this.activeReverbSpace !== config.reverb.space) {
        this.convolver.buffer = getReverbImpulse(this.ctx, config.reverb.space);
        this.activeReverbSpace = config.reverb.space;
      }
      const wet = clamp(config.reverb.wet, 0, 100) / 100;
      this.smooth(this.reverbDryGain.gain, Math.max(0.25, 1 - wet * 0.55));
      this.smooth(this.reverbWetGain.gain, wet * 0.85);
    } else {
      this.smooth(this.reverbDryGain.gain, 1);
      this.smooth(this.reverbWetGain.gain, 0);
    }

    // 9. Lip-Sync Audio Delay (0–500 ms)
    const delaySec = config.delay.enabled ? clamp(config.delay.delayMs, 0, 500) / 1000 : 0;
    this.smooth(this.delayNode.delayTime, delaySec, 0.025);
  }

  private applyAutoEq(config: DspConfig): void {
    const profile = config.autoeq.enabled ? findAutoEqProfile(config.autoeq.modelId) : undefined;
    const key = profile ? profile.id : 'off';

    if (key !== this.activeAutoEqKey) {
      this.activeAutoEqKey = key;
      this.autoEqPreamp.disconnect();
      for (const n of this.autoEqNodes) n.disconnect();

      if (!profile) {
        this.autoEqNodes = [];
        this.autoEqPreamp.connect(this.autoEqOutput);
        this.smooth(this.autoEqPreamp.gain, 1);
        return;
      }

      const nyquist = this.ctx.sampleRate * 0.48;
      this.autoEqNodes = profile.bands.map((b) => {
        const node = this.ctx.createBiquadFilter();
        node.type = b.type;
        node.frequency.value = clamp(b.frequency, MIN_FREQ, Math.min(MAX_FREQ, nyquist));
        node.gain.value = clamp(b.gain, -18, 18);
        node.Q.value = clamp(b.q, 0.1, 12);
        return node;
      });

      this.autoEqPreamp.connect(this.autoEqNodes[0]!);
      for (let i = 0; i < this.autoEqNodes.length - 1; i++) {
        this.autoEqNodes[i]!.connect(this.autoEqNodes[i + 1]!);
      }
      this.autoEqNodes.at(-1)!.connect(this.autoEqOutput);
      this.smooth(this.autoEqPreamp.gain, dbToLinear(clamp(profile.preampDb, -12, 6)));
    }
  }

  private applyEqBands(config: DspConfig): void {
    const hasSolo = config.bands.some((b) => b.enabled && b.solo);
    const active = config.eqEnabled
      ? config.bands.slice(0, MAX_EQ_BANDS).filter((b) => b.enabled && (!hasSolo || b.solo))
      : [];

    if (active.length !== this.eqNodes.length) {
      this.eqInput.disconnect();
      for (const node of this.eqNodes) node.disconnect();

      this.eqNodes = active.map(() => this.ctx.createBiquadFilter());
      if (this.eqNodes.length === 0) {
        this.eqInput.connect(this.eqOutput);
      } else {
        this.eqInput.connect(this.eqNodes[0]!);
        for (let i = 0; i < this.eqNodes.length - 1; i++) {
          this.eqNodes[i]!.connect(this.eqNodes[i + 1]!);
        }
        this.eqNodes.at(-1)!.connect(this.eqOutput);
      }
    }

    const nyquist = this.ctx.sampleRate * 0.48;
    for (let i = 0; i < active.length; i++) {
      const band = active[i]!;
      const node = this.eqNodes[i]!;
      const waType = mapToWebAudioFilterType(band.type);
      if (node.type !== waType) node.type = waType;
      this.smooth(node.frequency, clamp(band.frequency, MIN_FREQ, Math.min(MAX_FREQ, nyquist)));
      this.smooth(node.gain, clamp(band.gain, -24, 24));
      this.smooth(node.Q, clamp(band.q, 0.1, 18));
    }
  }

  private async startMicVad(): Promise<void> {
    if (this.micStream || this.micLoading || !navigator.mediaDevices?.getUserMedia) return;
    this.micLoading = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      if (!this.conversationEnabled) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      this.micStream = stream;
      this.micSource = this.ctx.createMediaStreamSource(stream);
      this.micFilter = this.ctx.createBiquadFilter();
      this.micFilter.type = 'bandpass';
      this.micFilter.frequency.value = 1200;
      this.micFilter.Q.value = 0.7;

      this.micAnalyser = this.ctx.createAnalyser();
      this.micAnalyser.fftSize = 512;
      this.micBuf = new Float32Array(new ArrayBuffer(this.micAnalyser.fftSize * 4));

      this.micSource.connect(this.micFilter);
      this.micFilter.connect(this.micAnalyser);

      this.micTimer = window.setInterval(() => {
        if (!this.micAnalyser || !this.micBuf) return;
        this.micAnalyser.getFloatTimeDomainData(this.micBuf);
        let sumSq = 0;
        for (const sample of this.micBuf) sumSq += sample * sample;
        const rms = Math.sqrt(sumSq / this.micBuf.length);
        const now = performance.now();
        if (rms > 0.032) {
          this.lastVoiceMs = now;
          this.smooth(this.conversationDuckGain.gain, 0.18, 0.07);
        } else if (now - this.lastVoiceMs > 1800) {
          this.smooth(this.conversationDuckGain.gain, 1, 0.25);
        }
      }, 110);
    } catch {
      this.smooth(this.conversationDuckGain.gain, 1, 0.1);
    } finally {
      this.micLoading = false;
    }
  }

  private stopMicVad(): void {
    if (this.micTimer !== null) {
      window.clearInterval(this.micTimer);
      this.micTimer = null;
    }
    try {
      this.micSource?.disconnect();
      this.micFilter?.disconnect();
    } catch {
      /* ignore */
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) track.stop();
      this.micStream = null;
    }
    this.micSource = null;
    this.micFilter = null;
    this.micAnalyser = null;
    this.micBuf = null;
    this.smooth(this.conversationDuckGain.gain, 1, 0.15);
  }

  isRecording(): boolean {
    return this.recorder !== null && this.recorder.state === 'recording';
  }

  startRecording(): void {
    if (this.isRecording()) return;
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Запись аудио не поддерживается этим браузером.');
    }
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    this.recordChunks = [];
    this.recordStartedAt = Date.now();
    const rec = new MediaRecorder(this.recordDest.stream, {
      mimeType: mime,
      audioBitsPerSecond: 192_000,
    });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.recordChunks.push(ev.data);
    };
    rec.start(250);
    this.recorder = rec;
  }

  async stopRecording(): Promise<OffscreenRecordingPayload> {
    const rec = this.recorder;
    if (!rec || rec.state === 'inactive') {
      throw new Error('Запись не была запущена.');
    }
    const durationMs = Math.max(100, Date.now() - this.recordStartedAt);
    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      rec.stop();
    });
    this.recorder = null;

    const blob = new Blob(this.recordChunks, { type: rec.mimeType || 'audio/webm' });
    this.recordChunks = [];
    const blobUrl = URL.createObjectURL(blob);
    // Automatically revoke object URL after download completes
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    return {
      blobUrl,
      filename: `pulse-plus-rec-${stamp}.webm`,
      durationMs,
      bytes: blob.size,
    };
  }

  /** Captures a 60 FPS meter snapshot: log-spaced FFT spectrum, oscilloscope & dynamics meters. */
  sampleMeters(): MeterSnapshot {
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    this.analyser.getFloatFrequencyData(this.fftBuf);
    this.analyser.getFloatTimeDomainData(this.waveBuf);

    const nyquist = this.ctx.sampleRate / 2;
    const binCount = this.fftBuf.length;
    const fft = new Array<number>(FFT_BARS);

    for (let i = 0; i < FFT_BARS; i++) {
      const f0 = normToFreq(i / FFT_BARS);
      const f1 = normToFreq((i + 1) / FFT_BARS);
      const b0 = Math.max(0, Math.floor((f0 / nyquist) * binCount));
      const b1 = Math.min(binCount - 1, Math.max(b0, Math.ceil((f1 / nyquist) * binCount)));
      let peakDb = -100;
      for (let b = b0; b <= b1; b++) {
        const val = this.fftBuf[b]!;
        if (val > peakDb) peakDb = val;
      }
      fft[i] = clamp((peakDb + 96) / 90, 0, 1);
    }

    const step = Math.floor(this.waveBuf.length / WAVE_POINTS);
    const waveform = new Array<number>(WAVE_POINTS);
    let fallbackPeak = 0;
    let sumSq = 0;
    for (let i = 0; i < WAVE_POINTS; i++) {
      const sample = clamp(this.waveBuf[i * step] ?? 0, -1, 1);
      waveform[i] = sample;
      const abs = Math.abs(sample);
      if (abs > fallbackPeak) fallbackPeak = abs;
      sumSq += sample * sample;
    }

    const useFallbackMeters =
      !this.worklet ||
      (this.workletMeters.peakL < 0.0005 &&
        this.workletMeters.peakR < 0.0005 &&
        fallbackPeak > 0.0005);

    const peakL = useFallbackMeters ? fallbackPeak : this.workletMeters.peakL;
    const peakR = useFallbackMeters ? fallbackPeak : this.workletMeters.peakR;
    const fallbackLufs = sumSq > 1e-9 ? 10 * Math.log10(sumSq / WAVE_POINTS) - 0.691 : -60;
    const lufs = useFallbackMeters ? fallbackLufs : this.workletMeters.lufs;

    return {
      fft,
      waveform,
      peakL,
      peakR,
      compReductionDb: this.compressor.reduction,
      limiterReductionDb: this.workletMeters.limiterReductionDb,
      lufs,
    };
  }

  async destroy(): Promise<void> {
    this.stopMicVad();
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        /* ignore */
      }
    }
    this.recorder = null;
    try {
      this.worklet?.disconnect();
      this.source.disconnect();
      this.masterSum.disconnect();
    } catch {
      /* ignore teardown errors */
    }
    for (const track of this.stream.getTracks()) track.stop();
    await this.ctx.close().catch(() => undefined);
  }
}
