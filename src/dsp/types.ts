export type EqFilterType =
  'lowshelf' | 'highshelf' | 'bell' | 'notch' | 'lowpass' | 'highpass' | 'bandpass' | 'peaking';

export interface EqBand {
  id: string;
  enabled: boolean;
  solo: boolean;
  type: EqFilterType;
  /** Center / cutoff frequency in Hz (20–20000). */
  frequency: number;
  /** Gain in dB (-24 to +24). Used by peaking, bell, lowshelf, highshelf. */
  gain: number;
  /** Quality factor (0.1–18). */
  q: number;
}

export type CompressorPresetId =
  'custom' | 'streaming' | 'music' | 'movies' | 'voice' | 'night' | 'gaming';

export interface CompressorConfig {
  enabled: boolean;
  preset: CompressorPresetId;
  /** Threshold in dBFS (-60 to 0). */
  threshold: number;
  /** Compression ratio (1 to 20). */
  ratio: number;
  /** Attack time in ms (0.5 to 200). */
  attack: number;
  /** Release time in ms (20 to 1000). */
  release: number;
  /** Soft knee width in dB (0 to 40). */
  knee: number;
  /** Post-compression makeup gain in dB (-12 to +24). */
  makeupGain: number;
  /** Parallel compression blend (0 = 100% dry, 100 = 100% wet). */
  dryWet: number;
}

export interface LimiterConfig {
  enabled: boolean;
  /** Brickwall output ceiling in dBFS (-6 to -0.1). */
  ceiling: number;
  /** Release time in ms (15 to 400). */
  release: number;
}

export interface BassConfig {
  enabled: boolean;
  /** Mid-bass body around 95 Hz (0 to 100%). */
  bass: number;
  /** Sub-bass foundation around 45 Hz (0 to 100%). */
  subBass: number;
  /** Analog-style low-end harmonic saturation (0 to 100%). */
  warmth: number;
  /** Upper-bass kick transient punch around 145 Hz (0 to 100%). */
  punch: number;
}

export interface VoiceConfig {
  enabled: boolean;
  /** Vocal presence around 3.2 kHz (0 to 100%). */
  presence: number;
  /** Speech intelligibility boost around 1.8 kHz (0 to 100%). */
  dialogueBoost: number;
  /** Soft downward expander background noise reduction (0 to 100%). */
  noiseReduction: number;
  /** Upper shimmer around 11 kHz (0 to 100%). */
  air: number;
  /** Articulation / de-mud & clarity (0 to 100%). */
  clarity: number;
}

export type StereoMode = 'mono' | 'normal' | 'wide' | 'ultra-wide';

export interface StereoConfig {
  enabled: boolean;
  mode: StereoMode;
  /** Effective M/S stereo width factor (0 = mono, 1 = normal, 2 = ultra wide). */
  width: number;
}

export interface LoudnessConfig {
  enabled: boolean;
  /** Target perceived loudness in LUFS (-24 to -9). */
  targetLufs: number;
}

export interface AutoEqConfig {
  enabled: boolean;
  /** Model ID from AUTOEQ_PROFILES (e.g. `airpods-pro-2`, `sony-xm5`). */
  modelId: string;
}

export interface DelayConfig {
  enabled: boolean;
  /** Lip-sync audio delay in ms (0–500). */
  delayMs: number;
}

export type ReverbSpace = 'room' | 'studio' | 'plate' | 'hall' | 'concert';

export interface ReverbConfig {
  enabled: boolean;
  space: ReverbSpace;
  /** Wet mix in percent (0–100). */
  wet: number;
  /** Wet high-pass filter cutoff in Hz (20–1000) to remove bass mud from the reverb tail. */
  lowCutHz: number;
  /** Wet low-pass damping cutoff in Hz (1500–20000) to soften bright reverb reflections. */
  highCutHz: number;
  /** Pre-delay before reverb onset in ms (0–120) to keep transients and vocals crisp. */
  preDelayMs: number;
  /** Tail decay duration in seconds (0.3–5.0). */
  decaySec: number;
}

export type SpatialMode = 'monitors' | 'cinema' | 'gaming' | 'binaural';

export interface SpatialConfig {
  enabled: boolean;
  mode: SpatialMode;
  /** Dry/Wet spatial blend in percent (0–100). */
  intensity: number;
  /** Virtual front speaker half-angle in degrees (15–90). */
  angleDeg: number;
  /** Perceived virtual speaker distance in meters (0.6–3.0). */
  distanceM: number;
  /** Head-shadow binaural crossfeed amount in percent (0–100). */
  crossfeed: number;
}

export interface PitchTempoConfig {
  enabled: boolean;
  /** Real-time AudioWorklet pitch shift in semitones (-12 to +12). */
  semitones: number;
  /** Tab media playback speed multiplier (0.5 to 2.0). */
  tempo: number;
}

export interface DspConfig {
  bypassed: boolean;
  /** Master input trim in dB (-18 to +18). */
  preampDb: number;
  /** Master output gain in dB (-18 to +12). */
  outputGainDb: number;
  /** Per-tab mixer volume in percent (0 to 300). */
  volumePct: number;
  /** Stereo L/R balance (-1 = full Left, 0 = Center, +1 = full Right). */
  balance: number;
  eqEnabled: boolean;
  bands: EqBand[];
  compressor: CompressorConfig;
  limiter: LimiterConfig;
  bass: BassConfig;
  voice: VoiceConfig;
  stereo: StereoConfig;
  loudness: LoudnessConfig;
  autoeq: AutoEqConfig;
  delay: DelayConfig;
  reverb: ReverbConfig;
  spatial: SpatialConfig;
  pitch: PitchTempoConfig;
}

export interface AudioPreset {
  id: string;
  name: string;
  builtIn: boolean;
  /** Preserved metadata when imported from Ears. */
  source?: 'audio-studio' | 'ears';
  createdAt: number;
  updatedAt: number;
  dsp: DspConfig;
}

export interface SiteProfile {
  host: string;
  presetId: string;
  enabled: boolean;
}

export interface MeterSnapshot {
  /** Normalized 0..1 FFT bins (128 bars mapped logarithmically 20Hz..20kHz). */
  fft: number[];
  /** Normalized -1..1 oscilloscope samples (128 points). */
  waveform: number[];
  peakL: number;
  peakR: number;
  compReductionDb: number;
  limiterReductionDb: number;
  lufs: number;
}
