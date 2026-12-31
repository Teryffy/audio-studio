import type {
  AudioPreset,
  CompressorConfig,
  CompressorPresetId,
  DspConfig,
  EqBand,
  EqFilterType,
  StereoMode,
} from './types';

export const STEREO_MODE_WIDTH: Record<StereoMode, number> = {
  mono: 0,
  normal: 1,
  wide: 1.45,
  'ultra-wide': 1.9,
};

export const COMPRESSOR_PRESETS: Record<
  Exclude<CompressorPresetId, 'custom'>,
  { label: string; config: Omit<CompressorConfig, 'enabled' | 'preset'> }
> = {
  streaming: {
    label: 'Streaming',
    config: {
      threshold: -20,
      ratio: 3.2,
      attack: 12,
      release: 160,
      knee: 14,
      makeupGain: 3,
      dryWet: 85,
    },
  },
  music: {
    label: 'Music',
    config: {
      threshold: -16,
      ratio: 2.4,
      attack: 18,
      release: 210,
      knee: 18,
      makeupGain: 2,
      dryWet: 65,
    },
  },
  movies: {
    label: 'Movies',
    config: {
      threshold: -26,
      ratio: 4.5,
      attack: 10,
      release: 280,
      knee: 20,
      makeupGain: 5.5,
      dryWet: 90,
    },
  },
  voice: {
    label: 'Voice',
    config: {
      threshold: -24,
      ratio: 4.0,
      attack: 6,
      release: 120,
      knee: 12,
      makeupGain: 4.5,
      dryWet: 90,
    },
  },
  night: {
    label: 'Night',
    config: {
      threshold: -34,
      ratio: 7.5,
      attack: 4,
      release: 260,
      knee: 16,
      makeupGain: 8,
      dryWet: 100,
    },
  },
  gaming: {
    label: 'Gaming',
    config: {
      threshold: -24,
      ratio: 5.0,
      attack: 3,
      release: 95,
      knee: 10,
      makeupGain: 5,
      dryWet: 85,
    },
  },
};

export function createBand(
  frequency: number,
  gain = 0,
  q = 1.1,
  type: EqFilterType = 'bell',
): EqBand {
  return {
    id: crypto.randomUUID(),
    enabled: true,
    solo: false,
    type,
    frequency,
    gain,
    q,
  };
}

export function createDefaultBands(): EqBand[] {
  return [
    createBand(60, 0, 0.71, 'lowshelf'),
    createBand(250, 0, 1.1, 'bell'),
    createBand(1000, 0, 1.1, 'bell'),
    createBand(4000, 0, 1.2, 'bell'),
    createBand(10000, 0, 0.71, 'highshelf'),
  ];
}

export function createDefaultDspConfig(): DspConfig {
  return {
    bypassed: false,
    preampDb: 0,
    outputGainDb: 0,
    volumePct: 100,
    balance: 0,
    eqEnabled: true,
    bands: createDefaultBands(),
    compressor: {
      enabled: false,
      preset: 'music',
      ...COMPRESSOR_PRESETS.music.config,
    },
    limiter: {
      enabled: true,
      ceiling: -0.3,
      release: 80,
    },
    bass: {
      enabled: false,
      bass: 0,
      subBass: 0,
      warmth: 0,
      punch: 0,
    },
    voice: {
      enabled: false,
      presence: 0,
      dialogueBoost: 0,
      noiseReduction: 0,
      air: 0,
      clarity: 0,
    },
    stereo: {
      enabled: false,
      mode: 'normal',
      width: 1,
    },
    loudness: {
      enabled: false,
      targetLufs: -14,
    },
    autoeq: {
      enabled: false,
      modelId: 'airpods-pro-2',
    },
    delay: {
      enabled: false,
      delayMs: 0,
    },
    reverb: {
      enabled: false,
      space: 'room',
      wet: 22,
      lowCutHz: 140,
      highCutHz: 9500,
      preDelayMs: 12,
      decaySec: 1.2,
    },
    spatial: {
      enabled: false,
      mode: 'monitors',
      intensity: 70,
      angleDeg: 32,
      distanceM: 1.4,
      crossfeed: 40,
    },
    pitch: {
      enabled: false,
      semitones: 0,
      tempo: 1,
    },
  };
}

function makePreset(id: string, name: string, mutate: (dsp: DspConfig) => void): AudioPreset {
  const dsp = createDefaultDspConfig();
  mutate(dsp);
  return {
    id,
    name,
    builtIn: true,
    source: 'audio-studio',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    dsp,
  };
}

export const FACTORY_PRESETS: readonly AudioPreset[] = [
  makePreset('factory-flat', 'Flat (Reference)', () => {
    /* neutral reference curve */
  }),
  makePreset('factory-hot', 'Hot (Драйв)', (d) => {
    d.bands = [
      createBand(50, 5.2, 0.78, 'lowshelf'),
      createBand(120, 3.0, 1.25, 'bell'),
      createBand(420, -1.8, 1.3, 'bell'),
      createBand(3200, 2.8, 1.15, 'bell'),
      createBand(11500, 3.8, 0.71, 'highshelf'),
    ];
    d.bass = { enabled: true, bass: 46, subBass: 52, warmth: 38, punch: 44 };
    d.stereo = { enabled: true, mode: 'wide', width: STEREO_MODE_WIDTH.wide };
    d.compressor = { enabled: true, preset: 'music', ...COMPRESSOR_PRESETS.music.config };
    d.limiter = { enabled: true, ceiling: -0.2, release: 65 };
  }),
  makePreset('factory-stable', 'Stable (Стабильный)', (d) => {
    d.bands = [
      createBand(65, 1.2, 0.71, 'lowshelf'),
      createBand(250, -0.8, 1.1, 'bell'),
      createBand(2200, 1.5, 1.1, 'bell'),
      createBand(10000, 1.2, 0.71, 'highshelf'),
    ];
    d.compressor = { enabled: true, preset: 'streaming', ...COMPRESSOR_PRESETS.streaming.config };
    d.loudness = { enabled: true, targetLufs: -14 };
    d.limiter = { enabled: true, ceiling: -0.3, release: 90 };
  }),
  makePreset('factory-bass-studio', 'Bass Studio', (d) => {
    d.bands = [
      createBand(48, 5.5, 0.8, 'lowshelf'),
      createBand(110, 3.2, 1.3, 'bell'),
      createBand(320, -1.8, 1.4, 'bell'),
      createBand(2800, 1.6, 1.1, 'bell'),
      createBand(11000, 2.4, 0.71, 'highshelf'),
    ];
    d.bass = { enabled: true, bass: 48, subBass: 55, warmth: 32, punch: 40 };
    d.compressor = { enabled: true, preset: 'music', ...COMPRESSOR_PRESETS.music.config };
    d.limiter = { enabled: true, ceiling: -0.3, release: 75 };
  }),
  makePreset('factory-vocal-clarity', 'Vocal & Podcast', (d) => {
    d.bands = [
      createBand(85, 0, 0.8, 'highpass'),
      createBand(240, -2.6, 1.5, 'bell'),
      createBand(1900, 3.5, 1.2, 'bell'),
      createBand(4200, 2.8, 1.4, 'peaking'),
      createBand(11500, 2.0, 0.71, 'highshelf'),
    ];
    d.voice = {
      enabled: true,
      presence: 55,
      dialogueBoost: 62,
      noiseReduction: 35,
      air: 30,
      clarity: 50,
    };
    d.compressor = { enabled: true, preset: 'voice', ...COMPRESSOR_PRESETS.voice.config };
    d.loudness = { enabled: true, targetLufs: -15 };
  }),
  makePreset('factory-cinema', 'Cinema Surround', (d) => {
    d.bands = [
      createBand(52, 4.5, 0.75, 'lowshelf'),
      createBand(280, -1.5, 1.2, 'bell'),
      createBand(2100, 2.5, 1.1, 'bell'),
      createBand(6500, 2.0, 1.3, 'bell'),
      createBand(12000, 3.0, 0.71, 'highshelf'),
    ];
    d.bass = { enabled: true, bass: 32, subBass: 45, warmth: 20, punch: 25 };
    d.voice = {
      enabled: true,
      presence: 30,
      dialogueBoost: 45,
      noiseReduction: 15,
      air: 25,
      clarity: 35,
    };
    d.stereo = { enabled: true, mode: 'wide', width: STEREO_MODE_WIDTH.wide };
    d.compressor = { enabled: true, preset: 'movies', ...COMPRESSOR_PRESETS.movies.config };
  }),
  makePreset('factory-night', 'Night Mode', (d) => {
    d.bands = [
      createBand(65, -4.0, 0.71, 'lowshelf'),
      createBand(220, -1.5, 1.2, 'bell'),
      createBand(2200, 3.2, 1.1, 'bell'),
      createBand(9000, -1.8, 0.71, 'highshelf'),
    ];
    d.voice = {
      enabled: true,
      presence: 40,
      dialogueBoost: 55,
      noiseReduction: 20,
      air: 10,
      clarity: 35,
    };
    d.compressor = { enabled: true, preset: 'night', ...COMPRESSOR_PRESETS.night.config };
    d.loudness = { enabled: true, targetLufs: -16 };
  }),
  makePreset('factory-gaming', 'Gaming Footsteps', (d) => {
    d.bands = [
      createBand(75, -2.5, 0.71, 'lowshelf'),
      createBand(320, -2.0, 1.3, 'bell'),
      createBand(2600, 4.2, 1.4, 'peaking'),
      createBand(5400, 5.0, 1.6, 'peaking'),
      createBand(11000, 2.2, 0.71, 'highshelf'),
    ];
    d.stereo = { enabled: true, mode: 'wide', width: STEREO_MODE_WIDTH.wide };
    d.compressor = { enabled: true, preset: 'gaming', ...COMPRESSOR_PRESETS.gaming.config };
  }),
  makePreset('factory-electronic', 'Electronic / Club', (d) => {
    d.bands = [
      createBand(42, 6.0, 0.71, 'lowshelf'),
      createBand(125, 2.5, 1.4, 'bell'),
      createBand(500, -2.2, 1.2, 'bell'),
      createBand(3500, 2.0, 1.2, 'bell'),
      createBand(12500, 4.0, 0.71, 'highshelf'),
    ];
    d.bass = { enabled: true, bass: 52, subBass: 60, warmth: 28, punch: 55 };
    d.stereo = { enabled: true, mode: 'wide', width: STEREO_MODE_WIDTH.wide };
  }),
  makePreset('factory-warm-studio', 'Warm Analog', (d) => {
    d.bands = [
      createBand(80, 2.5, 0.71, 'lowshelf'),
      createBand(260, 1.8, 0.9, 'bell'),
      createBand(3000, -1.2, 1.1, 'bell'),
      createBand(10500, 1.5, 0.71, 'highshelf'),
    ];
    d.bass = { enabled: true, bass: 24, subBass: 15, warmth: 58, punch: 18 };
    d.compressor = { enabled: true, preset: 'music', ...COMPRESSOR_PRESETS.music.config };
  }),
];
