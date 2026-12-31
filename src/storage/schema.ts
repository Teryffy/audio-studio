import type { AudioPreset, DspConfig, SiteProfile } from '@/dsp/types';
import { createDefaultDspConfig } from '@/dsp/presets';
import type { UiLocale } from '@/utils/i18n';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface NightScheduleConfig {
  enabled: boolean;
  /** Local hour (0–23) when Night Mode activates automatically. */
  startHour: number;
  /** Local hour (0–23) when daytime preset restores automatically. */
  endHour: number;
}

export interface StudioPreferences {
  locale: UiLocale;
  theme: ThemeMode;
  autoSave: boolean;
  showHudToasts: boolean;
  visualizerFps: 30 | 60;
  nightSchedule: NightScheduleConfig;
}

export interface StudioState {
  schemaVersion: 1;
  activePresetId: string;
  currentDsp: DspConfig;
  customPresets: AudioPreset[];
  siteProfiles: Record<string, SiteProfile>;
  preferences: StudioPreferences;
}

export const DEFAULT_PREFERENCES: StudioPreferences = {
  locale: 'en',
  theme: 'system',
  autoSave: true,
  showHudToasts: true,
  visualizerFps: 60,
  nightSchedule: {
    enabled: false,
    startHour: 23,
    endHour: 7,
  },
};

export function createDefaultStudioState(): StudioState {
  return {
    schemaVersion: 1,
    activePresetId: 'factory-flat',
    currentDsp: createDefaultDspConfig(),
    customPresets: [],
    siteProfiles: {},
    preferences: structuredClone(DEFAULT_PREFERENCES),
  };
}
