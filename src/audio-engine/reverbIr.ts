import type { ReverbSpace } from '@/dsp/types';

interface SpaceSpec {
  durationSec: number;
  decay: number;
  preDelayMs: number;
  dampAlpha: number;
  earlyReflect: readonly { ms: number; gainL: number; gainR: number }[];
}

const SPACE_SPECS: Record<ReverbSpace, SpaceSpec> = {
  room: {
    durationSec: 0.65,
    decay: 3.4,
    preDelayMs: 6,
    dampAlpha: 0.42,
    earlyReflect: [
      { ms: 9, gainL: 0.42, gainR: 0.24 },
      { ms: 16, gainL: 0.22, gainR: 0.38 },
      { ms: 25, gainL: 0.28, gainR: 0.19 },
    ],
  },
  studio: {
    durationSec: 1.05,
    decay: 3.1,
    preDelayMs: 11,
    dampAlpha: 0.35,
    earlyReflect: [
      { ms: 13, gainL: 0.36, gainR: 0.22 },
      { ms: 22, gainL: 0.19, gainR: 0.34 },
      { ms: 34, gainL: 0.24, gainR: 0.26 },
      { ms: 46, gainL: 0.17, gainR: 0.15 },
    ],
  },
  hall: {
    durationSec: 2.15,
    decay: 2.5,
    preDelayMs: 22,
    dampAlpha: 0.28,
    earlyReflect: [
      { ms: 24, gainL: 0.34, gainR: 0.18 },
      { ms: 39, gainL: 0.18, gainR: 0.32 },
      { ms: 58, gainL: 0.26, gainR: 0.21 },
      { ms: 79, gainL: 0.19, gainR: 0.25 },
    ],
  },
  concert: {
    durationSec: 3.1,
    decay: 2.1,
    preDelayMs: 32,
    dampAlpha: 0.22,
    earlyReflect: [
      { ms: 35, gainL: 0.32, gainR: 0.16 },
      { ms: 54, gainL: 0.16, gainR: 0.3 },
      { ms: 78, gainL: 0.24, gainR: 0.2 },
      { ms: 108, gainL: 0.18, gainR: 0.22 },
    ],
  },
};

const irCache = new Map<string, AudioBuffer>();

/**
 * Generates a deterministic, natural-sounding stereo acoustic impulse response
 * (early wall reflections + damped diffuse stereo tail) for Web Audio ConvolverNode.
 */
export function getReverbImpulse(ctx: AudioContext, space: ReverbSpace): AudioBuffer {
  const key = `${ctx.sampleRate}:${space}`;
  const cached = irCache.get(key);
  if (cached) return cached;

  const spec = SPACE_SPECS[space];
  const sr = ctx.sampleRate;
  const length = Math.max(1024, Math.floor(sr * spec.durationSec));
  const buffer = ctx.createBuffer(2, length, sr);
  const preDelaySamples = Math.floor((spec.preDelayMs / 1000) * sr);

  // Deterministic PRNG so room character stays consistent across sessions
  let seed = space.charCodeAt(0) * 16807 + 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    const alpha = spec.dampAlpha;

    // Early reflections give immediate 3D room width
    for (const ref of spec.earlyReflect) {
      const idx = Math.min(length - 1, Math.floor((ref.ms / 1000) * sr));
      data[idx] = (data[idx] ?? 0) + (ch === 0 ? ref.gainL : ref.gainR);
    }

    // Damped diffuse reverb tail
    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const env = Math.pow(1 - t, spec.decay);
      const white = nextRand();
      lp += alpha * (white - lp);
      data[i] = (data[i] ?? 0) + lp * env * 0.42;
    }
  }

  irCache.set(key, buffer);
  return buffer;
}
