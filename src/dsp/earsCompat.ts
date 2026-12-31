import {
  clamp,
  MAX_EQ_BANDS,
  MAX_FREQ,
  MAX_GAIN_DB,
  MAX_Q,
  MIN_FREQ,
  MIN_GAIN_DB,
  MIN_Q,
} from '@/utils/math';
import { createDefaultDspConfig } from './presets';
import type { AudioPreset, DspConfig, EqBand } from './types';

/**
 * Full bi-directional compatibility with "Ears: Bass Boost, EQ Any Audio!" JSON files.
 *
 * Supported Ears shapes:
 *   1. Standard multi-preset map: `{ "Preset A": { frequencies, gains, qs }, ... }`
 *   2. Wrapped presets map:       `{ "presets": { "Preset A": { frequencies, gains, qs }, ... } }`
 *   3. Single preset object:      `{ "name"?: "My EQ", "frequencies": [...], "gains": [...], "qs": [...] }`
 *   4. Array of Ears presets:     `[ { "name": "...", "frequencies": [...], "gains": [...], "qs": [...] } ]`
 *
 * Also handles Audio Studio's own extended multi-preset & single-preset JSON format.
 */

export interface EarsPresetShape {
  frequencies: number[];
  gains: number[];
  qs: number[];
}

export interface ImportedPresetBundle {
  format: 'ears' | 'audio-studio';
  presets: AudioPreset[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNumberArray(v: unknown): v is number[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'number' && Number.isFinite(item));
}

export function isEarsEntry(value: unknown): value is EarsPresetShape {
  if (!isObject(value)) return false;
  return isNumberArray(value.frequencies) && isNumberArray(value.gains) && isNumberArray(value.qs);
}

/** Converts an Ears `{ frequencies, gains, qs }` record into an Audio Studio preset without losing parameters. */
export function convertEarsToAudioStudio(name: string, ears: EarsPresetShape): AudioPreset {
  const count = Math.min(MAX_EQ_BANDS, ears.frequencies.length, ears.gains.length, ears.qs.length);
  const bands: EqBand[] = [];
  for (let i = 0; i < count; i++) {
    bands.push({
      id: crypto.randomUUID(),
      enabled: true,
      solo: false,
      type: 'peaking',
      frequency: clamp(ears.frequencies[i]!, MIN_FREQ, MAX_FREQ),
      gain: clamp(ears.gains[i]!, MIN_GAIN_DB, MAX_GAIN_DB),
      q: clamp(ears.qs[i]!, MIN_Q, MAX_Q),
    });
  }

  const dsp = createDefaultDspConfig();
  dsp.bands = bands.length > 0 ? bands : dsp.bands;
  // Keep brickwall limiter enabled by default so high-gain Ears bass boosts never clip.
  dsp.limiter = { enabled: true, ceiling: -0.3, release: 80 };

  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name: name.trim() || 'Ears Preset',
    builtIn: false,
    source: 'ears',
    createdAt: now,
    updatedAt: now,
    dsp,
  };
}

/** Checks if a preset uses only Ears-compatible EQ parameters (`frequencies`, `gains`, `qs`). */
export function isStrictlyEarsCompatible(dsp: DspConfig): boolean {
  const noExtraModules =
    !dsp.compressor.enabled &&
    !dsp.bass.enabled &&
    !dsp.voice.enabled &&
    !dsp.stereo.enabled &&
    !dsp.loudness.enabled &&
    Math.abs(dsp.preampDb) < 0.05 &&
    Math.abs(dsp.outputGainDb) < 0.05;
  const bandsCompatible = dsp.bands.every(
    (b) => b.enabled && (b.type === 'peaking' || b.type === 'bell'),
  );
  return noExtraModules && bandsCompatible;
}

/** Converts an Audio Studio preset back into `{ frequencies, gains, qs }` Ears format. */
export function convertAudioStudioToEars(preset: AudioPreset): EarsPresetShape {
  const activeBands = preset.dsp.bands.filter((b) => b.enabled);
  return {
    frequencies: activeBands.map((b) => Math.round(b.frequency * 100) / 100),
    gains: activeBands.map((b) => Math.round(b.gain * 100) / 100),
    qs: activeBands.map((b) => Math.round(b.q * 1000) / 1000),
  };
}

/** Exports one or more presets into Ears-compatible JSON map `{ [presetName]: { frequencies, gains, qs } }`. */
export function exportPresetsAsEarsJson(presets: readonly AudioPreset[]): string {
  const map: Record<string, EarsPresetShape> = {};
  for (const preset of presets) {
    map[preset.name] = convertAudioStudioToEars(preset);
  }
  return JSON.stringify(map, null, 2);
}

/** Exports presets in Audio Studio's extended full-DSP JSON format. */
export function exportPresetsAsStudioJson(presets: readonly AudioPreset[]): string {
  return JSON.stringify(
    {
      format: 'audio-studio-v1',
      exportedAt: new Date().toISOString(),
      presets,
    },
    null,
    2,
  );
}

export function normalizeDspConfig(raw: unknown): DspConfig {
  const base = createDefaultDspConfig();
  if (!isObject(raw)) return base;

  if (typeof raw.bypassed === 'boolean') base.bypassed = raw.bypassed;
  if (typeof raw.preampDb === 'number') base.preampDb = clamp(raw.preampDb, -18, 18);
  if (typeof raw.outputGainDb === 'number') base.outputGainDb = clamp(raw.outputGainDb, -18, 12);
  if (typeof raw.volumePct === 'number') base.volumePct = clamp(raw.volumePct, 0, 300);
  if (typeof raw.balance === 'number') base.balance = clamp(raw.balance, -1, 1);
  if (typeof raw.eqEnabled === 'boolean') base.eqEnabled = raw.eqEnabled;

  if (Array.isArray(raw.bands)) {
    const validTypes = new Set([
      'lowshelf',
      'highshelf',
      'bell',
      'notch',
      'lowpass',
      'highpass',
      'bandpass',
      'peaking',
    ]);
    const parsedBands: EqBand[] = [];
    for (const item of raw.bands.slice(0, MAX_EQ_BANDS)) {
      if (!isObject(item)) continue;
      if (typeof item.frequency !== 'number' || typeof item.gain !== 'number') continue;
      const type =
        typeof item.type === 'string' && validTypes.has(item.type)
          ? (item.type as EqBand['type'])
          : 'bell';
      parsedBands.push({
        id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
        enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
        solo: typeof item.solo === 'boolean' ? item.solo : false,
        type,
        frequency: clamp(item.frequency, MIN_FREQ, MAX_FREQ),
        gain: clamp(item.gain, MIN_GAIN_DB, MAX_GAIN_DB),
        q: typeof item.q === 'number' ? clamp(item.q, MIN_Q, MAX_Q) : 1.1,
      });
    }
    if (parsedBands.length > 0) base.bands = parsedBands;
  }

  const mergeObj = (target: object, source: unknown) => {
    if (!isObject(source)) return;
    const rec = target as Record<string, unknown>;
    for (const [k, v] of Object.entries(source)) {
      if (k in rec && typeof v === typeof rec[k]) rec[k] = v;
    }
  };

  mergeObj(base.compressor, raw.compressor);
  mergeObj(base.limiter, raw.limiter);
  mergeObj(base.bass, raw.bass);
  mergeObj(base.voice, raw.voice);
  mergeObj(base.stereo, raw.stereo);
  mergeObj(base.loudness, raw.loudness);
  mergeObj(base.autoeq, raw.autoeq);
  mergeObj(base.delay, raw.delay);
  mergeObj(base.reverb, raw.reverb);
  const validSpaces = new Set(['room', 'studio', 'plate', 'hall', 'concert']);
  if (!validSpaces.has(base.reverb.space)) base.reverb.space = 'room';
  base.reverb.wet = clamp(base.reverb.wet, 0, 100);
  base.reverb.lowCutHz = clamp(base.reverb.lowCutHz, 20, 1000);
  base.reverb.highCutHz = clamp(base.reverb.highCutHz, 1500, 20000);
  base.reverb.preDelayMs = clamp(base.reverb.preDelayMs, 0, 120);
  base.reverb.decaySec = clamp(base.reverb.decaySec, 0.3, 5.0);
  mergeObj(base.spatial, raw.spatial);
  const validSpatialModes = new Set(['monitors', 'cinema', 'gaming', 'binaural']);
  if (!validSpatialModes.has(base.spatial.mode)) base.spatial.mode = 'monitors';
  base.spatial.intensity = clamp(base.spatial.intensity, 0, 100);
  base.spatial.angleDeg = clamp(base.spatial.angleDeg, 15, 90);
  base.spatial.distanceM = clamp(base.spatial.distanceM, 0.6, 3.0);
  base.spatial.crossfeed = clamp(base.spatial.crossfeed, 0, 100);
  mergeObj(base.pitch, raw.pitch);
  return base;
}

/**
 * Automatically detects and parses either an Ears JSON file or an Audio Studio
 * JSON preset file without requiring the user to pick the format manually.
 */
export function parsePresetImport(rawJson: string): ImportedPresetBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Файл не является корректным JSON.');
  }

  // Case 1: Single Ears preset `{ frequencies, gains, qs }`
  if (isEarsEntry(parsed)) {
    const name =
      isObject(parsed) && typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : 'Ears Preset';
    return { format: 'ears', presets: [convertEarsToAudioStudio(name, parsed)] };
  }

  // Case 2: Audio Studio extended format `{ format: 'audio-studio-v1', presets: [...] }`
  if (isObject(parsed) && Array.isArray(parsed.presets)) {
    const first: unknown = parsed.presets[0];
    if (isEarsEntry(first)) {
      const earsPresets = parsed.presets
        .filter(isEarsEntry)
        .map((entry, idx) =>
          convertEarsToAudioStudio(
            isObject(entry) && typeof entry.name === 'string' ? entry.name : `Ears #${idx + 1}`,
            entry,
          ),
        );
      if (earsPresets.length > 0) return { format: 'ears', presets: earsPresets };
    }

    const studioPresets: AudioPreset[] = [];
    for (const item of parsed.presets) {
      if (!isObject(item) || !isObject(item.dsp)) continue;
      const now = Date.now();
      studioPresets.push({
        id: crypto.randomUUID(),
        name:
          typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Imported Preset',
        builtIn: false,
        source: item.source === 'ears' ? 'ears' : 'audio-studio',
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
        updatedAt: now,
        dsp: normalizeDspConfig(item.dsp),
      });
    }
    if (studioPresets.length > 0) return { format: 'audio-studio', presets: studioPresets };
  }

  // Case 3: Single Audio Studio preset `{ name, dsp }`
  if (isObject(parsed) && isObject(parsed.dsp)) {
    const now = Date.now();
    return {
      format: 'audio-studio',
      presets: [
        {
          id: crypto.randomUUID(),
          name:
            typeof parsed.name === 'string' && parsed.name.trim()
              ? parsed.name.trim()
              : 'Imported Preset',
          builtIn: false,
          source: 'audio-studio',
          createdAt: now,
          updatedAt: now,
          dsp: normalizeDspConfig(parsed.dsp),
        },
      ],
    };
  }

  // Case 4: Array of Ears presets
  if (Array.isArray(parsed)) {
    const earsPresets = parsed
      .filter(isEarsEntry)
      .map((entry, idx) =>
        convertEarsToAudioStudio(
          isObject(entry) && typeof entry.name === 'string' ? entry.name : `Ears #${idx + 1}`,
          entry,
        ),
      );
    if (earsPresets.length > 0) return { format: 'ears', presets: earsPresets };
  }

  // Case 5: Ears dictionary `{ "Bass Boost": { frequencies, gains, qs }, ... }` or `{ presets: { ... } }`
  if (isObject(parsed)) {
    const candidateMap = isObject(parsed.presets) ? parsed.presets : parsed;
    const earsPresets: AudioPreset[] = [];
    for (const [key, val] of Object.entries(candidateMap)) {
      if (isEarsEntry(val)) {
        earsPresets.push(convertEarsToAudioStudio(key, val));
      }
    }
    if (earsPresets.length > 0) return { format: 'ears', presets: earsPresets };
  }

  throw new Error(
    'Не удалось распознать формат пресета. Поддерживаются JSON-файлы Audio Studio и «Ears: Bass Boost, EQ Any Audio!».',
  );
}
