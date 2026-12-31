import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parsePresetImport } from '@/dsp/earsCompat';
import { createDefaultDspConfig } from '@/dsp/presets';
import type { AudioPreset, DspConfig, MeterSnapshot, SiteProfile } from '@/dsp/types';
import {
  errorMessage,
  METER_PORT_NAME,
  sendToBackground,
  type AttachedTabInfo,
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
import { useUndoRedo } from './useUndoRedo';

export interface AttachedTabSummary {
  tabId: number;
  host: string;
  title: string;
}

export function useAudioStudio(explicitTabId?: number) {
  const [studio, setStudio] = useState<StudioState>(() => createDefaultStudioState());
  const [tabInfo, setTabInfo] = useState<AttachedTabInfo | null>(null);
  const [attachedTabs, setAttachedTabs] = useState<AttachedTabSummary[]>([]);
  const [selectedTabId, setSelectedTabId] = useState<number | null>(explicitTabId ?? null);
  const [dsp, setDsp] = useState<DspConfig>(() => createDefaultDspConfig());
  const [activePresetId, setActivePresetId] = useState<string>('factory-flat');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const metersRef = useRef<MeterSnapshot | null>(null);
  const history = useUndoRedo<DspConfig>(createDefaultDspConfig());
  const studioRef = useRef(studio);
  useEffect(() => {
    studioRef.current = studio;
  }, [studio]);

  const allPresets = useMemo(() => getAllPresets(studio.customPresets), [studio.customPresets]);

  // Apply Light/Dark theme preference onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (studio.preferences.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = studio.preferences.theme;
  }, [studio.preferences.theme]);

  // Load persisted studio state & subscribe to updates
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

  // Resolve target tab (either URL ?tabId, popup's active tab, or first attached tab)
  const applyResolvedTab = useCallback(
    async (preferredTabId?: number | null) => {
      try {
        const list = await sendToBackground('tab:list-attached', {});
        setAttachedTabs(list);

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
          setActivePresetId(info.activePresetId);
          history.resetHistory(info.dsp, 'Текущее состояние вкладки');
        } else {
          const stored = await loadStudioState();
          setTabInfo(null);
          setDsp(stored.currentDsp);
          setActivePresetId(stored.activePresetId);
          history.resetHistory(stored.currentDsp, 'Сохранённые настройки');
        }
      } catch (err) {
        setError(errorMessage(err));
      }
    },
    [history],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await sendToBackground('tab:list-attached', {});
        if (!active) return;
        setAttachedTabs(list);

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
        setSelectedTabId(targetId);

        if (targetId !== null) {
          const info = await sendToBackground('tab:get-state', { tabId: targetId });
          if (!active) return;
          setTabInfo(info);
          setDsp(info.dsp);
          setActivePresetId(info.activePresetId);
          history.resetHistory(info.dsp, 'Текущее состояние вкладки');
        } else {
          const stored = await loadStudioState();
          if (!active) return;
          setTabInfo(null);
          setDsp(stored.currentDsp);
          setActivePresetId(stored.activePresetId);
          history.resetHistory(stored.currentDsp, 'Сохранённые настройки');
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, [explicitTabId, history]);

  // Connect live 60 FPS FFT + Oscilloscope + Dynamics meter port when tab is attached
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
      if (presetId !== undefined) setActivePresetId(presetId);

      // Persist immediately (only DSP + activePresetId) so closing the popup never drops edits
      // or clobbers customPresets/siteProfiles before initial load finishes.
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
        history.push(next, label, coalesceKey);

        // Immediately write currentDsp to chrome.storage.local/sync so settings survive popup close.
        void saveCurrentDsp(next);

        if (selectedTabId !== null) {
          void sendToBackground('tab:update-dsp', { tabId: selectedTabId, dsp: next });
        }
        return next;
      });
    },
    [history, selectedTabId],
  );

  const saveCurrentNow = useCallback(async () => {
    const cur = studioRef.current;
    // If a custom preset is active, update its saved DSP too; always persist currentDsp.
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
    flashNotice('Настройки сохранены (автосохранение активно)');
  }, [activePresetId, dsp, selectedTabId, flashNotice]);

  const attachTab = useCallback(async () => {
    if (selectedTabId === null) {
      setError(
        'Откройте вкладку со звуком (YouTube, Spotify, SoundCloud, Twitch) и нажмите на иконку Pulse+.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const info = await sendToBackground('tab:attach', { tabId: selectedTabId });
      setTabInfo(info);
      setDsp(info.dsp);
      setActivePresetId(info.activePresetId);
      setAttachedTabs(await sendToBackground('tab:list-attached', {}));
      flashNotice('DSP-движок подключён к вкладке');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [selectedTabId, flashNotice]);

  const detachTab = useCallback(async () => {
    if (selectedTabId === null) return;
    setBusy(true);
    setError(null);
    try {
      await sendToBackground('tab:detach', { tabId: selectedTabId });
      const info = await sendToBackground('tab:get-state', { tabId: selectedTabId });
      setTabInfo(info);
      setAttachedTabs(await sendToBackground('tab:list-attached', {}));
      flashNotice('DSP отключён от вкладки');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [selectedTabId, flashNotice]);

  const selectPreset = useCallback(
    async (presetId: string) => {
      const preset = allPresets.find((p) => p.id === presetId);
      if (!preset) return;
      const cloned = structuredClone(preset.dsp);
      history.push(cloned, `Пресет: ${preset.name}`);
      pushDspLive(cloned, preset.id);
      if (selectedTabId !== null) {
        const info = await sendToBackground('tab:apply-preset', {
          tabId: selectedTabId,
          presetId: preset.id,
        }).catch(() => null);
        if (info) setTabInfo(info);
      }
      flashNotice(`Применён пресет «${preset.name}»`);
    },
    [allPresets, history, pushDspLive, selectedTabId, flashNotice],
  );

  const saveNewPreset = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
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
      flashNotice(`Пресет «${trimmed}» сохранён`);
    },
    [dsp, flashNotice],
  );

  const renamePreset = useCallback(
    async (presetId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const nextCustom = studioRef.current.customPresets.map((p) =>
        p.id === presetId ? { ...p, name: trimmed, updatedAt: Date.now() } : p,
      );
      const nextState: StudioState = { ...studioRef.current, customPresets: nextCustom };
      await saveStudioState(nextState);
      setStudio(nextState);
      flashNotice(`Переименовано в «${trimmed}»`);
    },
    [flashNotice],
  );

  const deletePreset = useCallback(
    async (presetId: string) => {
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
      flashNotice('Пресет удалён');
    },
    [flashNotice],
  );

  const importPresetsFromJson = useCallback(
    async (rawJson: string) => {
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
        history.push(
          cloned,
          `Импорт (${bundle.format === 'ears' ? 'Ears' : 'Studio'}): ${first.name}`,
        );
        pushDspLive(cloned, first.id);
      }
      const label = bundle.format === 'ears' ? 'формата Ears' : 'Pulse+';
      flashNotice(`Импортировано пресетов (${label}): ${bundle.presets.length}`);
      return bundle;
    },
    [history, pushDspLive, flashNotice],
  );

  const setSiteProfile = useCallback(
    async (host: string, presetId: string, enabled = true) => {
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
      flashNotice(`Профиль сохранён для ${cleanHost}`);
    },
    [flashNotice],
  );

  const removeSiteProfile = useCallback(
    async (host: string) => {
      const nextSites = { ...studioRef.current.siteProfiles };
      Reflect.deleteProperty(nextSites, host);
      const nextState: StudioState = { ...studioRef.current, siteProfiles: nextSites };
      await saveStudioState(nextState);
      setStudio(nextState);
      flashNotice(`Профиль для ${host} удалён`);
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
  }, []);

  const performUndo = useCallback(() => {
    const prev = history.undo();
    if (prev) pushDspLive(prev);
  }, [history, pushDspLive]);

  const performRedo = useCallback(() => {
    const next = history.redo();
    if (next) pushDspLive(next);
  }, [history, pushDspLive]);

  const jumpHistory = useCallback(
    (idx: number) => {
      const target = history.jumpTo(idx);
      if (target) pushDspLive(target);
    },
    [history, pushDspLive],
  );

  const exportFullBackup = useCallback(() => exportFullSettingsBackup(), []);

  const importFullBackup = useCallback(
    async (rawJson: string) => {
      const next = await importFullSettingsBackup(rawJson);
      setStudio(next);
      history.push(next.currentDsp, 'Импорт полного бэкапа');
      pushDspLive(next.currentDsp, next.activePresetId);
      flashNotice('Все настройки и пресеты успешно импортированы');
    },
    [history, pushDspLive, flashNotice],
  );

  // Global keyboard shortcuts inside the Studio UI: Ctrl/Cmd+Z & Ctrl/Cmd+Shift+Z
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
    selectedTabId,
    setSelectedTabId: (id: number) => void applyResolvedTab(id),
    dsp,
    activePresetId,
    metersRef,
    busy,
    error,
    setError,
    notice,
    history,
    attachTab,
    detachTab,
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
