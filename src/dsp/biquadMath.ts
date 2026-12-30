import type { EqBand, EqFilterType } from './types';

/**
 * Exact digital biquad transfer function H(e^{jω}) using the Robert Bristow-Johnson
 * Audio EQ Cookbook formulas, matching Chromium's Web Audio API BiquadFilterNode.
 */
interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a0: number;
  a1: number;
  a2: number;
}

export function mapToWebAudioFilterType(type: EqFilterType): BiquadFilterType {
  return type === 'bell' ? 'peaking' : type;
}

export function computeBiquadCoeffs(
  type: EqFilterType,
  frequency: number,
  gainDb: number,
  q: number,
  sampleRate = 48_000,
): BiquadCoeffs {
  const f = Math.min(Math.max(frequency, 10), sampleRate * 0.49);
  const w0 = (2 * Math.PI * f) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const Q = Math.max(0.05, q);
  const alpha = sinW0 / (2 * Q);
  const A = 10 ** (gainDb / 40);

  switch (type) {
    case 'bell':
    case 'peaking':
      return {
        b0: 1 + alpha * A,
        b1: -2 * cosW0,
        b2: 1 - alpha * A,
        a0: 1 + alpha / A,
        a1: -2 * cosW0,
        a2: 1 - alpha / A,
      };
    case 'lowshelf': {
      // Web Audio uses shelf slope S=1 regardless of Q.
      const sqrtA2 = 2 * Math.sqrt(A) * (sinW0 / Math.SQRT2);
      return {
        b0: A * (A + 1 - (A - 1) * cosW0 + sqrtA2),
        b1: 2 * A * (A - 1 - (A + 1) * cosW0),
        b2: A * (A + 1 - (A - 1) * cosW0 - sqrtA2),
        a0: A + 1 + (A - 1) * cosW0 + sqrtA2,
        a1: -2 * (A - 1 + (A + 1) * cosW0),
        a2: A + 1 + (A - 1) * cosW0 - sqrtA2,
      };
    }
    case 'highshelf': {
      const sqrtA2 = 2 * Math.sqrt(A) * (sinW0 / Math.SQRT2);
      return {
        b0: A * (A + 1 + (A - 1) * cosW0 + sqrtA2),
        b1: -2 * A * (A - 1 + (A + 1) * cosW0),
        b2: A * (A + 1 + (A - 1) * cosW0 - sqrtA2),
        a0: A + 1 - (A - 1) * cosW0 + sqrtA2,
        a1: 2 * (A - 1 - (A + 1) * cosW0),
        a2: A + 1 - (A - 1) * cosW0 - sqrtA2,
      };
    }
    case 'lowpass':
      return {
        b0: (1 - cosW0) / 2,
        b1: 1 - cosW0,
        b2: (1 - cosW0) / 2,
        a0: 1 + alpha,
        a1: -2 * cosW0,
        a2: 1 - alpha,
      };
    case 'highpass':
      return {
        b0: (1 + cosW0) / 2,
        b1: -(1 + cosW0),
        b2: (1 + cosW0) / 2,
        a0: 1 + alpha,
        a1: -2 * cosW0,
        a2: 1 - alpha,
      };
    case 'bandpass':
      return {
        b0: alpha,
        b1: 0,
        b2: -alpha,
        a0: 1 + alpha,
        a1: -2 * cosW0,
        a2: 1 - alpha,
      };
    case 'notch':
      return {
        b0: 1,
        b1: -2 * cosW0,
        b2: 1,
        a0: 1 + alpha,
        a1: -2 * cosW0,
        a2: 1 - alpha,
      };
  }
}

export function evaluateBiquadDb(coeffs: BiquadCoeffs, freq: number, sampleRate = 48_000): number {
  const w = (2 * Math.PI * freq) / sampleRate;
  const cos1 = Math.cos(w);
  const sin1 = Math.sin(w);
  const cos2 = Math.cos(2 * w);
  const sin2 = Math.sin(2 * w);

  const b0 = coeffs.b0 / coeffs.a0;
  const b1 = coeffs.b1 / coeffs.a0;
  const b2 = coeffs.b2 / coeffs.a0;
  const a1 = coeffs.a1 / coeffs.a0;
  const a2 = coeffs.a2 / coeffs.a0;

  const numRe = b0 + b1 * cos1 + b2 * cos2;
  const numIm = -(b1 * sin1 + b2 * sin2);
  const denRe = 1 + a1 * cos1 + a2 * cos2;
  const denIm = -(a1 * sin1 + a2 * sin2);

  const magSq = (numRe * numRe + numIm * numIm) / Math.max(1e-18, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-12, magSq));
}

/** Evaluates combined EQ magnitude curve in dB at each frequency in `freqs`. */
export function computeCombinedEqCurve(
  bands: readonly EqBand[],
  freqs: readonly number[],
  sampleRate = 48_000,
): number[] {
  const hasSolo = bands.some((b) => b.enabled && b.solo);
  const active = bands.filter((b) => b.enabled && (!hasSolo || b.solo));
  const coeffsList = active.map((b) =>
    computeBiquadCoeffs(b.type, b.frequency, b.gain, b.q, sampleRate),
  );

  return freqs.map((f) => {
    let sum = 0;
    for (const c of coeffsList) sum += evaluateBiquadDb(c, f, sampleRate);
    return sum;
  });
}

export function computeSingleBandCurve(
  band: EqBand,
  freqs: readonly number[],
  sampleRate = 48_000,
): number[] {
  const coeffs = computeBiquadCoeffs(band.type, band.frequency, band.gain, band.q, sampleRate);
  return freqs.map((f) => evaluateBiquadDb(coeffs, f, sampleRate));
}
