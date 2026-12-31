import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parsePresetImport } from '@/dsp/earsCompat';
import { createDefaultDspConfig } from '@/dsp/presets';
import type { AudioPreset, DspConfig, MeterSnapshot, SiteProfile } from '@/dsp/types';
import {
  errorMessage,
  METER_PORT_NAME,
  sendToBackground,
  type AttachedTabInfo,
  type AudibleTabInfo,
  type MeterPortMessage,
} from '@/services/messages';
import {
  createDefaultStudioState,
  exportFullSettingsBackup,
  getAllPresets,
  importFullSettingsBackup,
  loadStudioState,
  saveCurrentDsp,
  saveStudioState,
  watchStudioState,
  type StudioPreferences,
  type StudioState,
} from '@/storage/storage';
import { createTranslator } from '@/utils/i18n';
import { useUndoRedo } from './useUndoRedo';

export interface AttachedTabSummary {
  tabId: number;
  host: string;
  title: string;
}

export type AbSlot = 'A' | 'B';

export function useAudioStudio(explicitTabId?: number) {
  const [studio, setStudio] = useState<StudioState>(() => createDefaultStudioState());
  const [tabInfo, setTabInfo] = useState<AttachedTabInfo | null>(null);
  const [attachedTabs, setAttachedTabs] = useState<AttachedTabSummary[]>([]);
  const [audibleTabs, setAudibleTabs] = useState<AudibleTabInfo[]>([]);
  const [selectedTabId, setSelectedTabId] = useState<number | null>(explicitTabId ?? null);
  const [dsp, setDsp] = useState<DspConfig>(() => createDefaultDspConfig());
  const [activePresetId, setActivePresetId] = useState<string>('factory-flat');
  const [recording, setRecording] = useState(false);
  const [abSlot, setAbSlot] = useState<AbSlot>('A');
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const metersRef = useRef<MeterSnapshot | null>(null);
  const history = useUndoRedo<DspConfig>(createDefaultDspConfig());
  const {
    resetHistory,
    push: pushHistory,
    undo: undoHistory,
    redo: redoHistory,
    jumpTo: jumpToHistory,
  } = history;
  const studioRef = useRef(studio);
  const abBankRef = useRef<{ A: DspConfig; B: DspConfig }>({
    A: createDefaultDspConfig(),
    B: createDefaultDspConfig(),
  });
  const abSlotRef = useRef<AbSlot>('A');

  useEffect(() => {
    studioRef.current = studio;
  }, [studio]);

  useEffect(() => {
    abSlotRef.current = abSlot;
  }, [abSlot]);

  const allPresets = useMemo(() => getAllPresets(studio.customPresets), [studio.customPresets]);

  useEffect(() => {
    const root = document.documentElement;
    if (studio.preferences.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = studio.preferences.theme;
    root.lang = studio.preferences.locale;
  }, [studio.preferences.theme, studio.preferences.locale]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const loaded = await loadStudioState();
      if (!active) return;
      setStudio(loaded);
    })();
    const unwatch = watchStudioState((next) => {
      setStudio(next);
    });
    return () => {
      active = false;
      unwatch();
    };
  }, []);

  const refreshAudibleTabs = useCallback(async () => {
    try {
      const [aud, att] = await Promise.all([
        sendToBackground('tab:list-audible', {}),
        sendToBackground('tab:list-attached', {}),
      ]);
      setAudibleTabs(aud);
      setAttachedTabs(att);
    } catch {
      /* ignore transient refresh error */
    }
  }, []);

  const applyResolvedTab = useCallback(
    async (preferredTabId?: number | null) => {
      try {
        const [list, aud] = await Promise.all([
          sendToBackground('tab:list-attached', {}),
          sendToBackground('tab:list-audible', {}),
        ]);
        setAttachedTabs(list);
        setAudibleTabs(aud);

        let targetId = preferredTabId ?? null;
        if (targetId === null) {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (activeTab?.id !== undefined && !activeTab.url?.startsWith('chrome-extension://')) {
            targetId = activeTab.id;
          } else if (list[0]) {
            targetId = list[0].tabId;
          }
        }

        setSelectedTabId(targetId);
        if (targetId !== null) {
          const info = await sendToBackground('tab:get-state', { tabId: targetId });
          setTabInfo(info);
          setDsp(info.dsp);
          setRecording(info.recording);
          setActivePresetId(info.activePresetId);
          abBankRef.current = { A: structuredClone(info.dsp), B: structuredClone(info.dsp) };
          setAbSlot('A');
          resetHistory(
            info.dsp,
            createTranslator(studioRef.current.preferences.locale)(
              'Current tab state',
              'Текущее состояние вкладки',
            ),
          );
        } else {
          const stored = await loadStudioState();
          setTabInfo(null);
          setDsp(stored.currentDsp);
          setRecording(false);
          setActivePresetId(stored.activePresetId);
          abBankRef.current = {
            A: structuredClone(stored.currentDsp),
            B: structuredClone(stored.currentDsp),
          };
          setAbSlot('A');
          resetHistory(
            stored.currentDsp,
            createTranslator(stored.preferences.locale)('Saved settings', 'Сохранённые настройки'),
          );
        }
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setInitialized(true);
      }
    },
    [resetHistory],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [list, aud] = await Promise.all([
          sendToBackground('tab:list-attached', {}),
          sendToBackground('tab:list-audible', {}),
        ]);
        if (!active) return;

        let targetId = explicitTabId ?? null;
        if (targetId === null) {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (activeTab?.id !== undefined && !activeTab.url?.startsWith('chrome-extension://')) {
            targetId = activeTab.id;
          } else if (list[0]) {
            targetId = list[0].tabId;
          }
        }
        if (!active) return;

        if (targetId !== null) {
          const info = await sendToBackground('tab:get-state', { tabId: targetId });
          if (!active) return;
          setAttachedTabs(list);
          setAudibleTabs(aud);
          setSelectedTabId(targetId);
          setTabInfo(info);
          setDsp(info.dsp);
          setRecording(info.recording);
          setActivePresetId(info.activePresetId);
          abBankRef.current = { A: structuredClone(info.dsp), B: structuredClone(info.dsp) };
          resetHistory(
            info.dsp,
            createTranslator(studioRef.current.preferences.locale)(
              'Current tab state',
              'Текущее состояние вкладки',
            ),
          );
        } else {
          const stored = await loadStudioState();
          if (!active) return;
          setAttachedTabs(list);
          setAudibleTabs(aud);
          setSelectedTabId(null);
          setTabInfo(null);
          setDsp(stored.currentDsp);
          setRecording(false);
          setActivePresetId(stored.activePresetId);
          abBankRef.current = {
            A: structuredClone(stored.currentDsp),
            B: structuredClone(stored.currentDsp),
          };
          resetHistory(
            stored.currentDsp,
            createTranslator(stored.preferences.locale)('Saved settings', 'Сохранённые настройки'),
          );
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setInitialized(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [explicitTabId, resetHistory]);

  useEffect(() => {
    if (!tabInfo?.attached || selectedTabId === null) {
      metersRef.current = null;
      return;
    }

    let port: chrome.runtime.Port | null = null;
    try {
      port = chrome.runtime.connect({ name: METER_PORT_NAME });
      const sub: MeterPortMessage = {
        type: 'subscribe',
        tabId: selectedTabId,
        fps: studio.preferences.visualizerFps,
      };
      port.postMessage(sub);
      port.onMessage.addListener((msg: unknown) => {
        const parsed = msg as Partial<MeterPortMessage>;
        if (parsed.type === 'meters' && parsed.snapshot) {
          metersRef.current = parsed.snapshot;
        }
      });
    } catch {
      /* offscreen may not be ready yet */
    }

    return () => {
      port?.disconnect();
    };
  }, [tabInfo?.attached, selectedTabId, studio.preferences.visualizerFps]);

  const flashNotice = useCallback((text: string) => {
    setNotice(text);
    window.setTimeout(() => {
      setNotice((prev) => (prev === text ? null : prev));
    }, 3200);
  }, []);

  const pushDspLive = useCallback(
    (nextDsp: DspConfig, presetId?: string) => {
      setDsp(nextDsp);
      abBankRef.current[abSlotRef.current] = structuredClone(nextDsp);
      if (presetId !== undefined) setActivePresetId(presetId);

      void saveCurrentDsp(nextDsp, presetId);

      if (selectedTabId !== null) {
        void sendToBackground('tab:update-dsp', {
          tabId: selectedTabId,
          dsp: nextDsp,
          activePresetId: presetId,
        });
      }
    },
    [selectedTabId],
  );

  const updateDsp = useCallback(
    (updater: (prev: DspConfig) => DspConfig, label: string, coalesceKey?: string) => {
      setDsp((prev) => {
        const next = updater(structuredClone(prev));
        abBankRef.current[abSlotRef.current] = structuredClone(next);
        pushHistory(next, label, coalesceKey);

        void saveCurrentDsp(next);

        if (selectedTabId !== null) {
          void sendToBackground('tab:update-dsp', { tabId: selectedTabId, dsp: next });
        }
        return next;
      });
    },
    [pushHistory, selectedTabId],
  );

  const switchAbSlot = useCallback(
    (nextSlot: AbSlot) => {
      if (nextSlot === abSlotRef.current) return;
      abBankRef.current[abSlotRef.current] = structuredClone(dsp);
      abSlotRef.current = nextSlot;
      setAbSlot(nextSlot);
      const loaded = structuredClone(abBankRef.current[nextSlot]);
      pushDspLive(loaded);
      const t = createTranslator(studioRef.current.preferences.locale);
      flashNotice(`${t('Compare slot', 'Слот сравнения')}: ${nextSlot}`);
    },
    [dsp, pushDspLive, flashNotice],
  );

  const copyAbSlot = useCallback(() => {
    const src = abSlotRef.current;
    const dst: AbSlot = src === 'A' ? 'B' : 'A';
    abBankRef.current[dst] = structuredClone(dsp);
    const t = createTranslator(studioRef.current.preferences.locale);
    flashNotice(
      t(`Copied ${src} settings to slot ${dst}`, `Настройки ${src} скопированы в слот ${dst}`),
    );
  }, [dsp, flashNotice]);

  const saveCurrentNow = useCallback(async () => {
    const cur = studioRef.current;
    const t = createTranslator(cur.preferences.locale);
    const nextCustom = cur.customPresets.map((p) =>
      p.id === activePresetId ? { ...p, dsp: structuredClone(dsp), updatedAt: Date.now() } : p,
    );
    const nextState: StudioState = {
      ...cur,
      activePresetId,
      currentDsp: structuredClone(dsp),
      customPresets: nextCustom,
    };
    await saveStudioState(nextState);
    setStudio(nextState);
    if (selectedTabId !== null) {
      await sendToBackground('tab:update-dsp', {
        tabId: selectedTabId,
        dsp,
        activePresetId,
      }).catch(() => undefined);
    }
    flashNotice(
      t('Settings saved (auto-save is active)', 'Настройки сохранены (автосохранение активно)'),
    );
  }, [activePresetId, dsp, selectedTabId, flashNotice]);

  const attachTab = useCallback(
    async (explicitId?: number) => {
      const t = createTranslator(studioRef.current.preferences.locale);
      const target = explicitId ?? selectedTabId;
      if (target === null) {
        setError(
          t(
            'Open a tab playing audio (YouTube, Spotify, SoundCloud, Twitch) and click the Pulse+ icon.',
            'Откройте вкладку со звуком (YouTube, Spotify, SoundCloud, Twitch) и нажмите на иконку Pulse+.',
          ),
        );
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const info = await sendToBackground('tab:attach', { tabId: target });
        if (target === selectedTabId || explicitId !== undefined) {
          setSelectedTabId(target);
          setTabInfo(info);
          setDsp(info.dsp);
          setRecording(info.recording);
          setActivePresetId(info.activePresetId);
          abBankRef.current = { A: structuredClone(info.dsp), B: structuredClone(info.dsp) };
          setAbSlot('A');
        }
        await refreshAudibleTabs();
        flashNotice(t('DSP engine connected to tab', 'DSP-движок подключён к вкладке'));
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [selectedTabId, refreshAudibleTabs, flashNotice],
  );

  const detachTab = useCallback(async () => {
    if (selectedTabId === null) return;
    const t = createTranslator(studioRef.current.preferences.locale);
    setBusy(true);
    setError(null);
    try {
      await sendToBackground('tab:detach', { tabId: selectedTabId });
      const info = await sendToBackground('tab:get-state', { tabId: selectedTabId });
      setTabInfo(info);
      setRecording(false);
      await refreshAudibleTabs();
      flashNotice(t('DSP disconnected from tab', 'DSP отключён от вкладки'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [selectedTabId, refreshAudibleTabs, flashNotice]);

  const toggleRecording = useCallback(async () => {
    const t = createTranslator(studioRef.current.preferences.locale);
    if (selectedTabId === null) {
      setError(
        t('Select a tab playing audio to record.', 'Выберите вкладку со звуком для записи.'),
      );
      return;
    }
    setError(null);
    try {
      if (!recording) {
        await sendToBackground('tab:record-start', { tabId: selectedTabId });
        const info = await sendToBackground('tab:get-state', { tabId: selectedTabId });
        setTabInfo(info);
        setRecording(true);
        await refreshAudibleTabs();
        flashNotice(t('Tab audio recording started (REC)', 'Запись звука вкладки запущена (REC)'));
      } else {
        const result = await sendToBackground('tab:record-stop', { tabId: selectedTabId });
        setRecording(false);
        await refreshAudibleTabs();
        const secs = Math.max(1, Math.round(result.durationMs / 1000));
        flashNotice(
          t(`Saved: ${result.filename} (${secs}s)`, `Сохранено: ${result.filename} (${secs} с)`),
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [selectedTabId, recording, refreshAudibleTabs, flashNotice]);

  const setTabMute = useCallback(async (tabId: number, muted: boolean) => {
    await sendToBackground('tab:set-mute', { tabId, muted }).catch(() => undefined);
    setAudibleTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, muted } : t)));
  }, []);

  const setTabVolume = useCallback(
    (tabId: number, volumePct: number) => {
      setAudibleTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, volumePct } : t)));
      if (tabId === selectedTabId) {
        setDsp((prev) => ({ ...prev, volumePct }));
      }
      void sendToBackground('tab:set-volume', { tabId, volumePct });
    },
    [selectedTabId],
  );

  const selectPreset = useCallback(
    async (presetId: string) => {
      const preset = allPresets.find((p) => p.id === presetId);
      if (!preset) return;
      const t = createTranslator(studioRef.current.preferences.locale);
      const cloned = structuredClone(preset.dsp);
      pushHistory(cloned, `${t('Preset', 'Пресет')}: ${preset.name}`);
      pushDspLive(cloned, preset.id);
      if (selectedTabId !== null) {
        const info = await sendToBackground('tab:apply-preset', {
          tabId: selectedTabId,
          presetId: preset.id,
        }).catch(() => null);
        if (info) setTabInfo(info);
      }
      flashNotice(t(`Applied preset "${preset.name}"`, `Применён пресет «${preset.name}»`));
    },
    [allPresets, pushHistory, pushDspLive, selectedTabId, flashNotice],
  );

  const saveNewPreset = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const t = createTranslator(studioRef.current.preferences.locale);
      const now = Date.now();
      const created: AudioPreset = {
        id: crypto.randomUUID(),
        name: trimmed,
        builtIn: false,
        source: 'audio-studio',
        createdAt: now,
        updatedAt: now,
        dsp: structuredClone(dsp),
      };
      const nextState: StudioState = {
        ...studioRef.current,
        activePresetId: created.id,
        currentDsp: created.dsp,
        customPresets: [...studioRef.current.customPresets, created],
      };
      await saveStudioState(nextState);
      setStudio(nextState);
      setActivePresetId(created.id);
      flashNotice(t(`Preset "${trimmed}" saved`, `Пресет «${trimmed}» сохранён`));
    },
    [dsp, flashNotice],
  );

  const renamePreset = useCallback(
    async (presetId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const t = createTranslator(studioRef.current.preferences.locale);
      const nextCustom = studioRef.current.customPresets.map((p) =>
        p.id === presetId ? { ...p, name: trimmed, updatedAt: Date.now() } : p,
      );
      const nextState: StudioState = { ...studioRef.current, customPresets: nextCustom };
      await saveStudioState(nextState);
      setStudio(nextState);
      flashNotice(t(`Renamed to "${trimmed}"`, `Переименовано в «${trimmed}»`));
    },
    [flashNotice],
  );

  const deletePreset = useCallback(
    async (presetId: string) => {
      const t = createTranslator(studioRef.current.preferences.locale);
      const nextCustom = studioRef.current.customPresets.filter((p) => p.id !== presetId);
      const nextSites: Record<string, SiteProfile> = {};
      for (const [host, profile] of Object.entries(studioRef.current.siteProfiles)) {
        if (profile.presetId !== presetId) nextSites[host] = profile;
      }
      const nextState: StudioState = {
        ...studioRef.current,
        customPresets: nextCustom,
        siteProfiles: nextSites,
        activePresetId:
          studioRef.current.activePresetId === presetId
            ? 'factory-flat'
            : studioRef.current.activePresetId,
      };
      await saveStudioState(nextState);
      setStudio(nextState);
      flashNotice(t('Preset deleted', 'Пресет удалён'));
    },
    [flashNotice],
  );

  const importPresetsFromJson = useCallback(
    async (rawJson: string) => {
      const t = createTranslator(studioRef.current.preferences.locale);
      setError(null);
      const bundle = parsePresetImport(rawJson);
      const nextState: StudioState = {
        ...studioRef.current,
        customPresets: [...studioRef.current.customPresets, ...bundle.presets],
      };
      await saveStudioState(nextState);
      setStudio(nextState);
      const first = bundle.presets[0];
      if (first) {
        const cloned = structuredClone(first.dsp);
        pushHistory(
          cloned,
          `${t('Import', 'Импорт')} (${bundle.format === 'ears' ? 'Ears' : 'Studio'}): ${first.name}`,
        );
        pushDspLive(cloned, first.id);
      }
      const label = bundle.format === 'ears' ? t('Ears format', 'формата Ears') : 'Pulse+';
      flashNotice(
        t(
          `Imported ${bundle.presets.length} preset(s) (${label})`,
          `Импортировано пресетов (${label}): ${bundle.presets.length}`,
        ),
      );
      return bundle;
    },
    [pushHistory, pushDspLive, flashNotice],
  );

  const setSiteProfile = useCallback(
    async (host: string, presetId: string, enabled = true) => {
      const t = createTranslator(studioRef.current.preferences.locale);
      const cleanHost = host
        .trim()
        .toLowerCase()
        .replace(/^www\./, '');
      if (!cleanHost) return;
      const nextSites: Record<string, SiteProfile> = {
        ...studioRef.current.siteProfiles,
        [cleanHost]: { host: cleanHost, presetId, enabled },
      };
      const nextState: StudioState = { ...studioRef.current, siteProfiles: nextSites };
      await saveStudioState(nextState);
      setStudio(nextState);
      flashNotice(t(`Profile saved for ${cleanHost}`, `Профиль сохранён для ${cleanHost}`));
    },
    [flashNotice],
  );

  const removeSiteProfile = useCallback(
    async (host: string) => {
      const t = createTranslator(studioRef.current.preferences.locale);
      const nextSites = { ...studioRef.current.siteProfiles };
      Reflect.deleteProperty(nextSites, host);
      const nextState: StudioState = { ...studioRef.current, siteProfiles: nextSites };
      await saveStudioState(nextState);
      setStudio(nextState);
      flashNotice(t(`Profile removed for ${host}`, `Профиль для ${host} удалён`));
    },
    [flashNotice],
  );

  const updatePreferences = useCallback(async (patch: Partial<StudioPreferences>) => {
    const nextState: StudioState = {
      ...studioRef.current,
      preferences: { ...studioRef.current.preferences, ...patch },
    };
    await saveStudioState(nextState);
    setStudio(nextState);
    if (patch.nightSchedule) {
      void sendToBackground('schedule:refresh', {});
    }
  }, []);

  const performUndo = useCallback(() => {
    const prev = undoHistory();
    if (prev) pushDspLive(prev);
  }, [undoHistory, pushDspLive]);

  const performRedo = useCallback(() => {
    const next = redoHistory();
    if (next) pushDspLive(next);
  }, [redoHistory, pushDspLive]);

  const jumpHistory = useCallback(
    (idx: number) => {
      const target = jumpToHistory(idx);
      if (target) pushDspLive(target);
    },
    [jumpToHistory, pushDspLive],
  );

  const exportFullBackup = useCallback(() => exportFullSettingsBackup(), []);

  const importFullBackup = useCallback(
    async (rawJson: string) => {
      const next = await importFullSettingsBackup(rawJson);
      const t = createTranslator(next.preferences.locale);
      setStudio(next);
      pushHistory(next.currentDsp, t('Full backup import', 'Импорт полного бэкапа'));
      pushDspLive(next.currentDsp, next.activePresetId);
      flashNotice(
        t(
          'All settings and presets imported successfully',
          'Все настройки и пресеты успешно импортированы',
        ),
      );
    },
    [pushHistory, pushDspLive, flashNotice],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) performRedo();
        else performUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [performUndo, performRedo]);

  return {
    studio,
    allPresets,
    tabInfo,
    attachedTabs,
    audibleTabs,
    refreshAudibleTabs,
    selectedTabId,
    setSelectedTabId: (id: number) => void applyResolvedTab(id),
    dsp,
    activePresetId,
    recording,
    toggleRecording,
    abSlot,
    switchAbSlot,
    copyAbSlot,
    metersRef,
    initialized,
    busy,
    error,
    setError,
    notice,
    history,
    attachTab,
    detachTab,
    setTabMute,
    setTabVolume,
    updateDsp,
    saveCurrentNow,
    selectPreset,
    saveNewPreset,
    renamePreset,
    deletePreset,
    importPresetsFromJson,
    setSiteProfile,
    removeSiteProfile,
    updatePreferences,
    performUndo,
    performRedo,
    jumpHistory,
    exportFullBackup,
    importFullBackup,
  };
}
