import type { AudioPreset, DspConfig, SiteProfile } from '@/dsp/types';
import { createDefaultDspConfig } from '@/dsp/presets';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface StudioPreferences {
  theme: ThemeMode;
  autoSave: boolean;
  showHudToasts: boolean;
  visualizerFps: 30 | 60;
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
  theme: 'system',
  autoSave: true,
  showHudToasts: true,
  visualizerFps: 60,
};

export function createDefaultStudioState(): StudioState {
  return {
    schemaVersion: 1,
    activePresetId: 'factory-flat',
    currentDsp: createDefaultDspConfig(),
    customPresets: [],
    siteProfiles: {},
    preferences: { ...DEFAULT_PREFERENCES },
  };
}
