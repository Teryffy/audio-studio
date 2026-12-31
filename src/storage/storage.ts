import { normalizeDspConfig } from '@/dsp/earsCompat';
import { FACTORY_PRESETS } from '@/dsp/presets';
import type { AudioPreset, DspConfig, SiteProfile } from '@/dsp/types';
import {
  createDefaultStudioState,
  DEFAULT_PREFERENCES,
  type StudioPreferences,
  type StudioState,
} from './schema';

export * from './schema';

const META_KEY = 'studioMeta';
const PRESETS_KEY = 'studioPresets';
const SITES_KEY = 'studioSites';
const DSP_KEY = 'studioCurrentDsp';

interface StudioMeta {
  schemaVersion: 1;
  activePresetId: string;
  preferences: StudioPreferences;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function normalizePresets(raw: unknown): AudioPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: AudioPreset[] = [];
  for (const item of raw) {
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
    out.push({
      id: item.id,
      name: item.name,
      builtIn: false,
      source: item.source === 'ears' ? 'ears' : 'audio-studio',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      dsp: normalizeDspConfig(item.dsp),
    });
  }
  return out;
}

function normalizeSites(raw: unknown): Record<string, SiteProfile> {
  if (!isObject(raw)) return {};
  const out: Record<string, SiteProfile> = {};
  for (const [host, item] of Object.entries(raw)) {
    if (!isObject(item) || typeof item.presetId !== 'string') continue;
    out[host] = {
      host,
      presetId: item.presetId,
      enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
    };
  }
  return out;
}

function normalizePrefs(raw: unknown): StudioPreferences {
  const base = structuredClone(DEFAULT_PREFERENCES);
  if (!isObject(raw)) return base;
  if (raw.locale === 'en' || raw.locale === 'ru') base.locale = raw.locale;
  if (raw.theme === 'system' || raw.theme === 'light' || raw.theme === 'dark')
    base.theme = raw.theme;
  if (typeof raw.autoSave === 'boolean') base.autoSave = raw.autoSave;
  if (typeof raw.showHudToasts === 'boolean') base.showHudToasts = raw.showHudToasts;
  if (raw.visualizerFps === 30 || raw.visualizerFps === 60) base.visualizerFps = raw.visualizerFps;
  if (isObject(raw.nightSchedule)) {
    const ns = raw.nightSchedule;
    if (typeof ns.enabled === 'boolean') base.nightSchedule.enabled = ns.enabled;
    if (typeof ns.startHour === 'number' && ns.startHour >= 0 && ns.startHour <= 23) {
      base.nightSchedule.startHour = Math.floor(ns.startHour);
    }
    if (typeof ns.endHour === 'number' && ns.endHour >= 0 && ns.endHour <= 23) {
      base.nightSchedule.endHour = Math.floor(ns.endHour);
    }
  }
  return base;
}

/**
 * Persists settings to `chrome.storage.sync` with automatic `chrome.storage.local`
 * fallback when large preset collections exceed the 8 KB per-item sync quota.
 */
async function safeSyncSet(items: Record<string, unknown>): Promise<void> {
  await chrome.storage.local.set(items);
  try {
    await chrome.storage.sync.set(items);
  } catch {
    // Sync quota exceeded (e.g. many 32-band custom presets) — local copy remains authoritative.
  }
}

export async function loadStudioState(): Promise<StudioState> {
  const defaults = createDefaultStudioState();
  const [syncData, localData] = await Promise.all([
    chrome.storage.sync.get([META_KEY, PRESETS_KEY, SITES_KEY, DSP_KEY]).catch(() => ({})),
    chrome.storage.local.get([META_KEY, PRESETS_KEY, SITES_KEY, DSP_KEY]).catch(() => ({})),
  ]);

  const pick = (key: string) =>
    (localData as Record<string, unknown>)[key] ?? (syncData as Record<string, unknown>)[key];

  const meta = pick(META_KEY);
  const activePresetId =
    isObject(meta) && typeof meta.activePresetId === 'string'
      ? meta.activePresetId
      : defaults.activePresetId;
  const preferences = isObject(meta) ? normalizePrefs(meta.preferences) : defaults.preferences;
  const customPresets = normalizePresets(pick(PRESETS_KEY));
  const siteProfiles = normalizeSites(pick(SITES_KEY));
  const rawDsp = pick(DSP_KEY);
  const currentDsp = rawDsp ? normalizeDspConfig(rawDsp) : defaults.currentDsp;

  return {
    schemaVersion: 1,
    activePresetId,
    currentDsp,
    customPresets,
    siteProfiles,
    preferences,
  };
}

export async function saveStudioState(state: StudioState): Promise<void> {
  const meta: StudioMeta = {
    schemaVersion: 1,
    activePresetId: state.activePresetId,
    preferences: state.preferences,
  };
  await safeSyncSet({
    [META_KEY]: meta,
    [PRESETS_KEY]: state.customPresets,
    [SITES_KEY]: state.siteProfiles,
    [DSP_KEY]: state.currentDsp,
  });
}

export async function saveCurrentDsp(dsp: DspConfig, activePresetId?: string): Promise<void> {
  if (activePresetId !== undefined) {
    const state = await loadStudioState();
    state.currentDsp = dsp;
    state.activePresetId = activePresetId;
    await saveStudioState(state);
    return;
  }
  await safeSyncSet({ [DSP_KEY]: dsp });
}

export function getAllPresets(customPresets: readonly AudioPreset[]): AudioPreset[] {
  return [...FACTORY_PRESETS, ...customPresets];
}

export function findPresetById(
  customPresets: readonly AudioPreset[],
  id: string,
): AudioPreset | undefined {
  return getAllPresets(customPresets).find((p) => p.id === id);
}

export function watchStudioState(callback: (state: StudioState) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' && area !== 'sync') return;
    if (
      META_KEY in changes ||
      PRESETS_KEY in changes ||
      SITES_KEY in changes ||
      DSP_KEY in changes
    ) {
      void loadStudioState().then(callback);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export interface FullBackupPayload {
  format: 'audio-studio-backup-v1';
  exportedAt: string;
  state: StudioState;
}

export async function exportFullSettingsBackup(): Promise<string> {
  const state = await loadStudioState();
  const payload: FullBackupPayload = {
    format: 'audio-studio-backup-v1',
    exportedAt: new Date().toISOString(),
    state,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importFullSettingsBackup(rawJson: string): Promise<StudioState> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file.');
  }
  if (!isObject(parsed)) throw new Error('Invalid Pulse+ settings file format.');

  const rawState = isObject(parsed.state) ? parsed.state : parsed;
  if (
    !('currentDsp' in rawState) &&
    !('customPresets' in rawState) &&
    !('siteProfiles' in rawState)
  ) {
    throw new Error('No Pulse+ settings found in this file.');
  }

  const defaults = createDefaultStudioState();
  const next: StudioState = {
    schemaVersion: 1,
    activePresetId:
      typeof rawState.activePresetId === 'string'
        ? rawState.activePresetId
        : defaults.activePresetId,
    currentDsp: normalizeDspConfig(rawState.currentDsp),
    customPresets: normalizePresets(rawState.customPresets),
    siteProfiles: normalizeSites(rawState.siteProfiles),
    preferences: normalizePrefs(rawState.preferences),
  };

  await saveStudioState(next);
  return next;
}
