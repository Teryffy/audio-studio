import type { ReverbSpace } from '@/dsp/types';
import { clamp } from '@/utils/math';

export interface ReverbSpaceDefaults {
  labelEn: string;
  labelRu: string;
  decaySec: number;
  preDelayMs: number;
}

export const REVERB_SPACE_DEFAULTS: Record<ReverbSpace, ReverbSpaceDefaults> = {
  room: { labelEn: 'Room', labelRu: 'Комната', decaySec: 0.7, preDelayMs: 6 },
  studio: { labelEn: 'Studio', labelRu: 'Студия', decaySec: 1.1, preDelayMs: 12 },
  plate: { labelEn: 'Plate', labelRu: 'Plate', decaySec: 1.6, preDelayMs: 18 },
  hall: { labelEn: 'Hall', labelRu: 'Зал', decaySec: 2.4, preDelayMs: 24 },
  concert: { labelEn: 'Concert', labelRu: 'Концерт', decaySec: 3.4, preDelayMs: 32 },
};

interface SpaceSpec {
  decayPower: number;
  dampAlpha: number;
  tailLevel: number;
  earlyReflect: readonly { ms: number; gainL: number; gainR: number }[];
}

const SPACE_SPECS: Record<ReverbSpace, SpaceSpec> = {
  room: {
    decayPower: 3.4,
    dampAlpha: 0.45,
    tailLevel: 0.4,
    earlyReflect: [
      { ms: 4, gainL: 0.4, gainR: 0.22 },
      { ms: 11, gainL: 0.2, gainR: 0.36 },
      { ms: 19, gainL: 0.26, gainR: 0.18 },
    ],
  },
  studio: {
    decayPower: 3.1,
    dampAlpha: 0.38,
    tailLevel: 0.4,
    earlyReflect: [
      { ms: 5, gainL: 0.34, gainR: 0.2 },
      { ms: 14, gainL: 0.18, gainR: 0.32 },
      { ms: 25, gainL: 0.22, gainR: 0.24 },
      { ms: 36, gainL: 0.16, gainR: 0.14 },
    ],
  },
  plate: {
    decayPower: 2.4,
    dampAlpha: 0.52,
    tailLevel: 0.46,
    earlyReflect: [
      { ms: 2, gainL: 0.3, gainR: 0.28 },
      { ms: 6, gainL: 0.26, gainR: 0.31 },
      { ms: 11, gainL: 0.24, gainR: 0.22 },
      { ms: 17, gainL: 0.2, gainR: 0.23 },
    ],
  },
  hall: {
    decayPower: 2.5,
    dampAlpha: 0.3,
    tailLevel: 0.42,
    earlyReflect: [
      { ms: 10, gainL: 0.32, gainR: 0.17 },
      { ms: 24, gainL: 0.17, gainR: 0.3 },
      { ms: 42, gainL: 0.24, gainR: 0.2 },
      { ms: 62, gainL: 0.18, gainR: 0.23 },
    ],
  },
  concert: {
    decayPower: 2.1,
    dampAlpha: 0.24,
    tailLevel: 0.42,
    earlyReflect: [
      { ms: 14, gainL: 0.3, gainR: 0.16 },
      { ms: 32, gainL: 0.16, gainR: 0.28 },
      { ms: 56, gainL: 0.22, gainR: 0.19 },
      { ms: 84, gainL: 0.17, gainR: 0.21 },
    ],
  },
};

const MAX_CACHE_ENTRIES = 24;
const irCache = new Map<string, AudioBuffer>();

export function quantizeDecaySec(decaySec: number): number {
  return Math.round(clamp(decaySec, 0.3, 5.0) * 10) / 10;
}

/**
 * Generates a deterministic, natural-sounding stereo acoustic impulse response
 * (early wall reflections + damped diffuse stereo tail) for Web Audio ConvolverNode.
 * Pre-delay, Low-Cut, and High-Cut run as real-time AudioNodes around the convolver.
 */
export function getReverbImpulse(
  ctx: AudioContext,
  space: ReverbSpace,
  decaySec: number,
): AudioBuffer {
  const qDecay = quantizeDecaySec(decaySec);
  const key = `${ctx.sampleRate}:${space}:${qDecay.toFixed(1)}`;
  const cached = irCache.get(key);
  if (cached) return cached;

  const spec = SPACE_SPECS[space];
  const sr = ctx.sampleRate;
  const length = Math.max(1024, Math.floor(sr * qDecay));
  const buffer = ctx.createBuffer(2, length, sr);

  // Energy compensation so longer decay times keep a steady perceived level
  const lengthNorm = 1 / Math.sqrt(Math.max(0.5, qDecay));

  let seed = (space.charCodeAt(0) * 16807 + space.charCodeAt(1) * 31 + 1337) % 2147483647;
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
    const tailScale = spec.tailLevel * lengthNorm;
    for (let i = 0; i < length; i++) {
      const t = i / Math.max(1, length);
      const env = Math.pow(1 - t, spec.decayPower);
      const white = nextRand();
      lp += alpha * (white - lp);
      data[i] = (data[i] ?? 0) + lp * env * tailScale;
    }
  }

  if (irCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = irCache.keys().next().value;
    if (oldestKey !== undefined) irCache.delete(oldestKey);
  }
  irCache.set(key, buffer);
  return buffer;
}
