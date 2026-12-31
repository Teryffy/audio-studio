/**
 * Pulse+ real-time AudioWorklet DSP Processor.
 *
 * Runs directly on the dedicated Web Audio rendering thread (128-sample blocks):
 *   1. Soft downward expander (Voice Noise Reduction)
 *   2. Dual-tap Hann-windowed granular Pitch Shifter (-12 .. +12 semitones)
 *   3. Low-band harmonic warmth saturation (Bass Warmth)
 *   4. Mid/Side Stereo Width with bass-mono coherence (< 140 Hz)
 *   5. Loudness Normalization (short-term RMS / LUFS-approximated auto-leveler)
 *   6. True Brickwall Lookahead Limiter (5 ms lookahead, guarantees zero clipping)
 */
class AudioStudioDspProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'warmth', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      {
        name: 'noiseReduction',
        defaultValue: 0,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      },
      { name: 'stereoWidth', defaultValue: 1, minValue: 0, maxValue: 2, automationRate: 'k-rate' },
      {
        name: 'loudnessEnabled',
        defaultValue: 0,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      },
      {
        name: 'targetLufs',
        defaultValue: -14,
        minValue: -24,
        maxValue: -9,
        automationRate: 'k-rate',
      },
      {
        name: 'limiterEnabled',
        defaultValue: 1,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      },
      {
        name: 'limiterCeilingDb',
        defaultValue: -0.3,
        minValue: -6,
        maxValue: -0.05,
        automationRate: 'k-rate',
      },
      {
        name: 'limiterReleaseMs',
        defaultValue: 80,
        minValue: 15,
        maxValue: 400,
        automationRate: 'k-rate',
      },
      {
        name: 'pitchSemitones',
        defaultValue: 0,
        minValue: -12,
        maxValue: 12,
        automationRate: 'k-rate',
      },
    ];
  }

  constructor() {
    super();
    const sr = sampleRate || 48000;
    // 5 ms lookahead ring buffer for true brickwall peak limiting
    this.lookaheadSamples = Math.max(32, Math.round(sr * 0.005));
    this.delayL = new Float32Array(this.lookaheadSamples);
    this.delayR = new Float32Array(this.lookaheadSamples);
    this.delayIdx = 0;

    // Granular dual-head pitch shifter ring buffer (power-of-two for fast bitmask wrap)
    this.pitchBufSize = 4096;
    this.pitchMask = this.pitchBufSize - 1;
    this.pitchWin = 2048;
    this.pitchL = new Float32Array(this.pitchBufSize);
    this.pitchR = new Float32Array(this.pitchBufSize);
    this.pitchWrite = 0;
    this.pitchPhase = 0;

    // 1-pole crossover state for bass-mono / low-end warmth split (~140 Hz)
    this.lpCoeff = 1 - Math.exp((-2 * Math.PI * 140) / sr);
    this.lpL = 0;
    this.lpR = 0;

    // Noise reduction expander envelope
    this.nrEnv = 0;
    this.nrGain = 1;

    // Loudness normalizer state
    this.rmsAcc = 1e-6;
    this.loudnessGain = 1;

    // Brickwall limiter gain envelope
    this.limGain = 1;

    // Metering throttle (~30 Hz to main thread)
    this.meterCounter = 0;
    this.meterInterval = Math.max(1, Math.round(sr / 128 / 30));
    this.maxPeakL = 0;
    this.maxPeakR = 0;
    this.minLimGain = 1;
  }

  readInterp(buf, pos) {
    const mask = this.pitchMask;
    const i0 = Math.floor(pos) & mask;
    const i1 = (i0 + 1) & mask;
    const frac = pos - Math.floor(pos);
    return buf[i0] + (buf[i1] - buf[i0]) * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] ?? output[0];
    if (!input || input.length === 0) {
      outL.fill(0);
      if (outR !== outL) outR.fill(0);
      return true;
    }

    const inL = input[0];
    const inR = input[1] ?? input[0];
    const n = outL.length;
    const sr = sampleRate || 48000;

    const warmth = parameters.warmth[0];
    const nr = parameters.noiseReduction[0];
    const stereoWidth = parameters.stereoWidth[0];
    const loudnessOn = parameters.loudnessEnabled[0] >= 0.5;
    const targetLufs = parameters.targetLufs[0];
    const limiterOn = parameters.limiterEnabled[0] >= 0.5;
    const ceilingLin = Math.pow(10, parameters.limiterCeilingDb[0] / 20);
    const limReleaseCoeff = Math.exp(
      -1 / Math.max(1, (parameters.limiterReleaseMs[0] / 1000) * sr),
    );
    const pitchSemi = parameters.pitchSemitones[0];
    const pitchActive = Math.abs(pitchSemi) > 0.04;
    const pitchStep = pitchActive ? (1 - Math.pow(2, pitchSemi / 12)) / this.pitchWin : 0;

    const nrAttack = Math.exp(-1 / (0.004 * sr));
    const nrRelease = Math.exp(-1 / (0.08 * sr));
    const nrThresh = 0.0018 + nr * 0.022;
    const rmsCoeff = Math.exp(-1 / (0.4 * sr));
    const loudSmooth = Math.exp(-1 / (0.35 * sr));

    const lpC = this.lpCoeff;
    const delayLen = this.lookaheadSamples;
    const pMask = this.pitchMask;
    const pWin = this.pitchWin;

    for (let i = 0; i < n; i++) {
      let l = inL[i];
      let r = inR[i];

      // 1. Soft downward expander (Noise Reduction)
      if (nr > 0.005) {
        const level = Math.max(Math.abs(l), Math.abs(r));
        this.nrEnv =
          level > this.nrEnv
            ? nrAttack * this.nrEnv + (1 - nrAttack) * level
            : nrRelease * this.nrEnv + (1 - nrRelease) * level;
        let targetNrGain = 1;
        if (this.nrEnv < nrThresh) {
          const ratio = this.nrEnv / Math.max(1e-6, nrThresh);
          const floor = 1 - nr * 0.88;
          targetNrGain = floor + (1 - floor) * (ratio * ratio);
        }
        this.nrGain += (targetNrGain - this.nrGain) * 0.02;
        l *= this.nrGain;
        r *= this.nrGain;
      }

      // 2. Dual-tap Hann-windowed Pitch Shifter (always feeds ring buffer for click-free toggle)
      this.pitchL[this.pitchWrite] = l;
      this.pitchR[this.pitchWrite] = r;
      if (pitchActive) {
        const p1 = this.pitchPhase;
        const p2 = p1 >= 0.5 ? p1 - 0.5 : p1 + 0.5;
        const w1 = 0.5 * (1 - Math.cos(2 * Math.PI * p1));
        const w2 = 0.5 * (1 - Math.cos(2 * Math.PI * p2));
        const pos1 = this.pitchWrite - p1 * pWin + this.pitchBufSize;
        const pos2 = this.pitchWrite - p2 * pWin + this.pitchBufSize;
        l = this.readInterp(this.pitchL, pos1) * w1 + this.readInterp(this.pitchL, pos2) * w2;
        r = this.readInterp(this.pitchR, pos1) * w1 + this.readInterp(this.pitchR, pos2) * w2;
        let nextPhase = p1 + pitchStep;
        if (nextPhase >= 1) nextPhase -= 1;
        else if (nextPhase < 0) nextPhase += 1;
        this.pitchPhase = nextPhase;
      }
      this.pitchWrite = (this.pitchWrite + 1) & pMask;

      // Split low band (~140 Hz) for bass warmth & bass-mono phase coherence
      this.lpL += lpC * (l - this.lpL);
      this.lpR += lpC * (r - this.lpR);
      let lowL = this.lpL;
      let lowR = this.lpR;
      let hiL = l - lowL;
      let hiR = r - lowR;

      // 3. Bass Warmth (warm tube-like soft saturation on low band only)
      if (warmth > 0.005) {
        const drive = 1 + warmth * 2.8;
        const norm = 1 / Math.tanh(drive);
        lowL = Math.tanh(lowL * drive) * norm;
        lowR = Math.tanh(lowR * drive) * norm;
      }

      // 4. Stereo Mid/Side Width on upper frequencies (keeps sub-bass tight & centered)
      if (Math.abs(stereoWidth - 1) > 0.005) {
        const mid = (hiL + hiR) * 0.5;
        const side = (hiL - hiR) * 0.5 * stereoWidth;
        const comp = stereoWidth > 1 ? 1 / Math.sqrt(1 + (stereoWidth - 1) * 0.35) : 1;
        hiL = (mid + side) * comp;
        hiR = (mid - side) * comp;
        if (stereoWidth < 0.05) {
          const lowMono = (lowL + lowR) * 0.5;
          lowL = lowMono;
          lowR = lowMono;
        }
      }

      l = lowL + hiL;
      r = lowR + hiR;

      // 5. Short-term RMS Loudness Normalizer
      const energy = 0.5 * (l * l + r * r);
      this.rmsAcc = rmsCoeff * this.rmsAcc + (1 - rmsCoeff) * energy;
      if (loudnessOn) {
        const currentLufs = 10 * Math.log10(Math.max(1e-10, this.rmsAcc)) - 0.691;
        if (currentLufs > -52) {
          const diffDb = Math.max(-14, Math.min(14, targetLufs - currentLufs));
          const desired = Math.pow(10, diffDb / 20);
          this.loudnessGain = loudSmooth * this.loudnessGain + (1 - loudSmooth) * desired;
        }
      } else {
        this.loudnessGain += (1 - this.loudnessGain) * 0.01;
      }
      l *= this.loudnessGain;
      r *= this.loudnessGain;

      // 6. True Brickwall Lookahead Limiter
      const delayedL = this.delayL[this.delayIdx];
      const delayedR = this.delayR[this.delayIdx];
      this.delayL[this.delayIdx] = l;
      this.delayR[this.delayIdx] = r;
      this.delayIdx = (this.delayIdx + 1) % delayLen;

      if (limiterOn) {
        const peak = Math.max(Math.abs(l), Math.abs(r), Math.abs(delayedL), Math.abs(delayedR));
        const desiredGain = peak > ceilingLin ? ceilingLin / peak : 1;
        if (desiredGain < this.limGain) {
          this.limGain = desiredGain;
        } else {
          this.limGain = limReleaseCoeff * this.limGain + (1 - limReleaseCoeff) * desiredGain;
        }
        const safeL = Math.max(-ceilingLin, Math.min(ceilingLin, delayedL * this.limGain));
        const safeR = Math.max(-ceilingLin, Math.min(ceilingLin, delayedR * this.limGain));
        outL[i] = safeL;
        if (outR !== outL) outR[i] = safeR;
        if (this.limGain < this.minLimGain) this.minLimGain = this.limGain;
        const absL = Math.abs(safeL);
        const absR = Math.abs(safeR);
        if (absL > this.maxPeakL) this.maxPeakL = absL;
        if (absR > this.maxPeakR) this.maxPeakR = absR;
      } else {
        outL[i] = delayedL;
        if (outR !== outL) outR[i] = delayedR;
        const absL = Math.abs(delayedL);
        const absR = Math.abs(delayedR);
        if (absL > this.maxPeakL) this.maxPeakL = absL;
        if (absR > this.maxPeakR) this.maxPeakR = absR;
      }
    }

    this.meterCounter++;
    if (this.meterCounter >= this.meterInterval) {
      this.meterCounter = 0;
      const lufs = 10 * Math.log10(Math.max(1e-10, this.rmsAcc)) - 0.691;
      const limiterReductionDb = this.minLimGain < 0.999 ? 20 * Math.log10(this.minLimGain) : 0;
      this.port.postMessage({
        peakL: this.maxPeakL,
        peakR: this.maxPeakR,
        limiterReductionDb,
        lufs,
      });
      this.maxPeakL = 0;
      this.maxPeakR = 0;
      this.minLimGain = 1;
    }

    return true;
  }
}

registerProcessor('audio-studio-dsp', AudioStudioDspProcessor);
