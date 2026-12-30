export const MIN_FREQ = 20;
export const MAX_FREQ = 20_000;
export const MIN_GAIN_DB = -24;
export const MAX_GAIN_DB = 24;
export const MIN_Q = 0.1;
export const MAX_Q = 18;
export const MAX_EQ_BANDS = 32;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function dbToLinear(db: number): number {
  return 10 ** (db / 20);
}

export function linearToDb(linear: number): number {
  if (linear <= 1e-6) return -120;
  return 20 * Math.log10(linear);
}

/** Logarithmic frequency [20..20000] → normalized [0..1]. */
export function freqToNorm(freq: number): number {
  const f = clamp(freq, MIN_FREQ, MAX_FREQ);
  return Math.log(f / MIN_FREQ) / Math.log(MAX_FREQ / MIN_FREQ);
}

/** Normalized [0..1] → logarithmic frequency [20..20000]. */
export function normToFreq(norm: number): number {
  const n = clamp(norm, 0, 1);
  return MIN_FREQ * (MAX_FREQ / MIN_FREQ) ** n;
}

export function formatFreq(hz: number): string {
  if (hz >= 1000) {
    const khz = hz / 1000;
    return `${khz >= 10 ? khz.toFixed(1) : khz.toFixed(2)} kHz`;
  }
  return `${Math.round(hz)} Hz`;
}

export function formatDb(db: number, digits = 1): string {
  const rounded = Number(db.toFixed(digits));
  const prefix = rounded > 0 ? '+' : '';
  return `${prefix}${rounded.toFixed(digits)} dB`;
}
