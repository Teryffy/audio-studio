import type { SpatialConfig, SpatialMode } from '@/dsp/types';
import { clamp } from '@/utils/math';

export interface SpatialModePreset {
  labelEn: string;
  labelRu: string;
  shortEn: string;
  shortRu: string;
  descEn: string;
  descRu: string;
  intensity: number;
  angleDeg: number;
  distanceM: number;
  crossfeed: number;
  surroundLevel: number;
  hrtfWeight: number;
  elevationM: number;
}

export const SPATIAL_MODE_PRESETS: Record<SpatialMode, SpatialModePreset> = {
  monitors: {
    labelEn: 'Studio Monitors',
    labelRu: 'Студийные мониторы',
    shortEn: 'Monitors',
    shortRu: 'Мониторы',
    descEn: 'Projects the soundstage in front of you like nearfield studio monitors',
    descRu: 'Выносит сцену перед вами как пара ближних студийных колонок',
    intensity: 70,
    angleDeg: 32,
    distanceM: 1.4,
    crossfeed: 40,
    surroundLevel: 0,
    hrtfWeight: 0.85,
    elevationM: 0.05,
  },
  cinema: {
    labelEn: 'Cinema 5.1',
    labelRu: 'Кино 5.1',
    shortEn: 'Cinema',
    shortRu: 'Кино 5.1',
    descEn: 'Wide front stage plus virtual rear HRTF surround channels',
    descRu: 'Широкая фронтальная сцена + тыловые HRTF-каналы окружения',
    intensity: 80,
    angleDeg: 44,
    distanceM: 2.0,
    crossfeed: 28,
    surroundLevel: 0.34,
    hrtfWeight: 0.92,
    elevationM: 0.14,
  },
  gaming: {
    labelEn: 'Gaming 3D',
    labelRu: 'Игры 3D',
    shortEn: 'Gaming',
    shortRu: 'Игры 3D',
    descEn: 'Crisp HRTF positional cues and wide 360° immersion',
    descRu: 'Чёткое HRTF-позиционирование и широкий объём вокруг головы',
    intensity: 85,
    angleDeg: 58,
    distanceM: 1.2,
    crossfeed: 18,
    surroundLevel: 0.44,
    hrtfWeight: 1.0,
    elevationM: 0.08,
  },
  binaural: {
    labelEn: 'Crossfeed',
    labelRu: 'Crossfeed',
    shortEn: 'Crossfeed',
    shortRu: 'Crossfeed',
    descEn: 'Natural Bauer crossfeed (ITD + head shadow) for fatigue-free headphone listening',
    descRu: 'Естественный Bauer-crossfeed (ITD + тень головы) против усталости в наушниках',
    intensity: 68,
    angleDeg: 24,
    distanceM: 1.1,
    crossfeed: 78,
    surroundLevel: 0,
    hrtfWeight: 0.42,
    elevationM: 0,
  },
};

function createHrtfPanner(ctx: AudioContext): PannerNode {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'inverse';
  p.refDistance = 1;
  p.maxDistance = 12;
  p.rolloffFactor = 0.28;
  p.coneInnerAngle = 360;
  p.coneOuterAngle = 360;
  p.coneOuterGain = 1;
  return p;
}

/**
 * Real-time Virtual 3D / Spatial Audio processor combining:
 *  1. MIT KEMAR HRTF Virtual Front Speakers (`PannerNode` with `panningModel: 'HRTF'`)
 *  2. Ambient Side-Difference Rear Surround HRTF channels (±115° for Cinema / Gaming)
 *  3. Bauer/Linkwitz Binaural Crossfeed (0.28 ms ITD delay + 750 Hz head-shadow low-pass)
 *
 * Designed to sit BEFORE the Brickwall Lookahead Limiter so peaks stay cleanly protected.
 */
export class SpatialAudioStage {
  readonly input: GainNode;
  readonly output: GainNode;

  private readonly ctx: AudioContext;
  private readonly dryGain: GainNode;
  private readonly wetGain: GainNode;
  private readonly splitter: ChannelSplitterNode;

  // Front virtual speakers (HRTF)
  private readonly frontLeftPanner: PannerNode;
  private readonly frontRightPanner: PannerNode;
  private readonly hrtfBus: GainNode;

  // Rear surround virtual speakers (HRTF, fed from decorrelated L-R / R-L ambient difference)
  private readonly diffLFromL: GainNode;
  private readonly diffLFromR: GainNode;
  private readonly diffRFromR: GainNode;
  private readonly diffRFromL: GainNode;
  private readonly rearHpfL: BiquadFilterNode;
  private readonly rearHpfR: BiquadFilterNode;
  private readonly rearDelayL: DelayNode;
  private readonly rearDelayR: DelayNode;
  private readonly rearLeftPanner: PannerNode;
  private readonly rearRightPanner: PannerNode;
  private readonly surroundGain: GainNode;

  // Bauer/Linkwitz Binaural Crossfeed (ITD + Head-shadow LPF)
  private readonly cfDelayLtoR: DelayNode;
  private readonly cfDelayRtoL: DelayNode;
  private readonly cfShadowLtoR: BiquadFilterNode;
  private readonly cfShadowRtoL: BiquadFilterNode;
  private readonly cfCrossGainL: GainNode;
  private readonly cfCrossGainR: GainNode;
  private readonly cfDirectGainL: GainNode;
  private readonly cfDirectGainR: GainNode;
  private readonly cfMerger: ChannelMergerNode;
  private readonly cfBus: GainNode;

  private readonly wetSum: GainNode;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.wetGain.gain.value = 0;

    this.splitter = ctx.createChannelSplitter(2);
    this.wetSum = ctx.createGain();

    // Ensure listener faces forward (-Z) with upright head (+Y)
    const listener = ctx.listener;
    if ('forwardX' in listener) {
      listener.forwardX.value = 0;
      listener.forwardY.value = 0;
      listener.forwardZ.value = -1;
      listener.upX.value = 0;
      listener.upY.value = 1;
      listener.upZ.value = 0;
      listener.positionX.value = 0;
      listener.positionY.value = 0;
      listener.positionZ.value = 0;
    }

    // 1. Front HRTF virtual speakers
    this.frontLeftPanner = createHrtfPanner(ctx);
    this.frontRightPanner = createHrtfPanner(ctx);
    this.hrtfBus = ctx.createGain();

    // 2. Rear surround HRTF ambient channels (±115°, Haas delayed + bass-cleaned)
    this.diffLFromL = ctx.createGain();
    this.diffLFromL.gain.value = 0.5;
    this.diffLFromR = ctx.createGain();
    this.diffLFromR.gain.value = -0.5;

    this.diffRFromR = ctx.createGain();
    this.diffRFromR.gain.value = 0.5;
    this.diffRFromL = ctx.createGain();
    this.diffRFromL.gain.value = -0.5;

    this.rearHpfL = ctx.createBiquadFilter();
    this.rearHpfL.type = 'highpass';
    this.rearHpfL.frequency.value = 190;
    this.rearHpfL.Q.value = 0.71;

    this.rearHpfR = ctx.createBiquadFilter();
    this.rearHpfR.type = 'highpass';
    this.rearHpfR.frequency.value = 190;
    this.rearHpfR.Q.value = 0.71;

    this.rearDelayL = ctx.createDelay(0.05);
    this.rearDelayL.delayTime.value = 0.011;
    this.rearDelayR = ctx.createDelay(0.05);
    this.rearDelayR.delayTime.value = 0.014;

    this.rearLeftPanner = createHrtfPanner(ctx);
    this.rearRightPanner = createHrtfPanner(ctx);
    this.positionPanner(this.rearLeftPanner, -115, 1.8, 0.15);
    this.positionPanner(this.rearRightPanner, 115, 1.8, 0.15);

    this.surroundGain = ctx.createGain();
    this.surroundGain.gain.value = 0;

    // 3. Binaural Crossfeed (ITD 0.28 ms + 750 Hz head-shadow low-pass)
    this.cfDelayLtoR = ctx.createDelay(0.01);
    this.cfDelayLtoR.delayTime.value = 0.00028;
    this.cfDelayRtoL = ctx.createDelay(0.01);
    this.cfDelayRtoL.delayTime.value = 0.00028;

    this.cfShadowLtoR = ctx.createBiquadFilter();
    this.cfShadowLtoR.type = 'lowpass';
    this.cfShadowLtoR.frequency.value = 750;
    this.cfShadowLtoR.Q.value = 0.71;

    this.cfShadowRtoL = ctx.createBiquadFilter();
    this.cfShadowRtoL.type = 'lowpass';
    this.cfShadowRtoL.frequency.value = 750;
    this.cfShadowRtoL.Q.value = 0.71;

    this.cfDirectGainL = ctx.createGain();
    this.cfDirectGainR = ctx.createGain();
    this.cfCrossGainL = ctx.createGain();
    this.cfCrossGainR = ctx.createGain();
    this.cfMerger = ctx.createChannelMerger(2);
    this.cfBus = ctx.createGain();

    // Wire Dry path
    this.input.connect(this.dryGain);
    this.dryGain.connect(this.output);

    // Wire Splitter
    this.input.connect(this.splitter);

    // Front HRTF wiring
    this.splitter.connect(this.frontLeftPanner, 0);
    this.splitter.connect(this.frontRightPanner, 1);
    this.frontLeftPanner.connect(this.hrtfBus);
    this.frontRightPanner.connect(this.hrtfBus);
    this.hrtfBus.connect(this.wetSum);

    // Rear Surround wiring (L - R -> Rear Left, R - L -> Rear Right)
    this.splitter.connect(this.diffLFromL, 0);
    this.splitter.connect(this.diffLFromR, 1);
    this.diffLFromL.connect(this.rearHpfL);
    this.diffLFromR.connect(this.rearHpfL);
    this.rearHpfL.connect(this.rearDelayL).connect(this.rearLeftPanner).connect(this.surroundGain);

    this.splitter.connect(this.diffRFromR, 1);
    this.splitter.connect(this.diffRFromL, 0);
    this.diffRFromR.connect(this.rearHpfR);
    this.diffRFromL.connect(this.rearHpfR);
    this.rearHpfR.connect(this.rearDelayR).connect(this.rearRightPanner).connect(this.surroundGain);

    this.surroundGain.connect(this.wetSum);

    // Crossfeed wiring
    this.splitter.connect(this.cfDirectGainL, 0);
    this.splitter.connect(this.cfDirectGainR, 1);
    this.cfDirectGainL.connect(this.cfMerger, 0, 0);
    this.cfDirectGainR.connect(this.cfMerger, 0, 1);

    // Cross L -> R and R -> L through head-shadow & ITD delay
    this.splitter
      .connect(this.cfDelayLtoR, 0)
      .connect(this.cfShadowLtoR)
      .connect(this.cfCrossGainR)
      .connect(this.cfMerger, 0, 1);

    this.splitter
      .connect(this.cfDelayRtoL, 1)
      .connect(this.cfShadowRtoL)
      .connect(this.cfCrossGainL)
      .connect(this.cfMerger, 0, 0);

    this.cfMerger.connect(this.cfBus);
    this.cfBus.connect(this.wetSum);

    this.wetSum.connect(this.wetGain);
    this.wetGain.connect(this.output);
  }

  private smooth(param: AudioParam, value: number, tc = 0.02): void {
    param.setTargetAtTime(value, this.ctx.currentTime, tc);
  }

  private positionPanner(
    panner: PannerNode,
    azimuthDeg: number,
    distM: number,
    elevM: number,
  ): void {
    const rad = (azimuthDeg * Math.PI) / 180;
    const x = Math.sin(rad) * distM;
    const z = -Math.cos(rad) * distM;
    this.smooth(panner.positionX, x, 0.025);
    this.smooth(panner.positionY, elevM, 0.025);
    this.smooth(panner.positionZ, z, 0.025);
  }

  applyConfig(config: SpatialConfig): void {
    if (!config.enabled || config.intensity <= 0) {
      this.smooth(this.dryGain.gain, 1, 0.015);
      this.smooth(this.wetGain.gain, 0, 0.015);
      return;
    }

    const spec = SPATIAL_MODE_PRESETS[config.mode] ?? SPATIAL_MODE_PRESETS.monitors;
    const angle = clamp(config.angleDeg, 15, 90);
    const dist = clamp(config.distanceM, 0.6, 3.0);
    const cf = clamp(config.crossfeed, 0, 100) / 100;
    const wet = clamp(config.intensity, 0, 100) / 100;

    // Update front virtual speakers in 3D space
    this.positionPanner(this.frontLeftPanner, -angle, dist, spec.elevationM);
    this.positionPanner(this.frontRightPanner, angle, dist, spec.elevationM);

    // Rear surround speaker distance tracks front distance subtly
    const rearDist = clamp(dist * 1.15, 0.9, 3.4);
    this.positionPanner(this.rearLeftPanner, -115, rearDist, spec.elevationM + 0.08);
    this.positionPanner(this.rearRightPanner, 115, rearDist, spec.elevationM + 0.08);

    // Crossfeed ITD scales slightly with speaker angle (narrower angle -> shorter ITD)
    const itdSec = 0.00018 + (angle / 90) * 0.00018;
    this.smooth(this.cfDelayLtoR.delayTime, itdSec, 0.02);
    this.smooth(this.cfDelayRtoL.delayTime, itdSec, 0.02);

    // Level-compensated direct vs crossfeed ratio
    const crossLevel = cf * 0.42;
    const directLevel = 1 / (1 + crossLevel * 0.65);
    this.smooth(this.cfDirectGainL.gain, directLevel);
    this.smooth(this.cfDirectGainR.gain, directLevel);
    this.smooth(this.cfCrossGainL.gain, crossLevel * directLevel);
    this.smooth(this.cfCrossGainR.gain, crossLevel * directLevel);

    // Blend HRTF virtual speakers vs Crossfeed bus with loudness compensation for distance rolloff
    const distMakeup = Math.pow(Math.max(1, dist), 0.24);
    const hrtfWeight = spec.hrtfWeight;
    const cfWeight = 1 - hrtfWeight * 0.65;
    const sumNorm = 1 / Math.max(0.75, hrtfWeight + cfWeight * 0.72);

    this.smooth(this.hrtfBus.gain, hrtfWeight * distMakeup * sumNorm * 0.92);
    this.smooth(this.cfBus.gain, cfWeight * sumNorm * 0.78);
    this.smooth(this.surroundGain.gain, spec.surroundLevel * distMakeup * sumNorm);

    // Click-free Dry / Wet crossfade
    this.smooth(this.dryGain.gain, 1 - wet * 0.92, 0.02);
    this.smooth(this.wetGain.gain, wet, 0.02);
  }
}
