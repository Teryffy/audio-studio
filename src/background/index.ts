import type { DspConfig } from '@/dsp/types';
import {
  errorMessage,
  sendToOffscreen,
  type AttachedTabInfo,
  type AudibleTabInfo,
  type BackgroundRequest,
  type Envelope,
  type HudToastMessage,
  type RecordingResult,
  type TempoControlMessage,
} from '@/services/messages';
import { extractSiteHost } from '@/services/siteMatcher';
import {
  findPresetById,
  getAllPresets,
  loadStudioState,
  saveCurrentDsp,
  saveStudioState,
} from '@/storage/storage';
import { createTranslator } from '@/utils/i18n';
import { sendAirPodsNativeRequest } from './airpodsNative';
import { ensureOffscreenAudioHost } from './offscreen';

interface CapturedTabRecord {
  tabId: number;
  host: string;
  activePresetId: string;
  dsp: DspConfig;
  state: 'starting' | 'active' | 'stopping';
}

interface NightRuntimeMeta {
  active: boolean;
  previousPresetId: string;
}

const SESSION_KEY = 'capturedTabs';
const NIGHT_META_KEY = 'pulseNightMeta';
const NIGHT_ALARM_NAME = 'pulse-night-schedule';

async function readSessionMap(): Promise<Record<string, CapturedTabRecord>> {
  const stored = await chrome.storage.session.get(SESSION_KEY);
  return (stored[SESSION_KEY] as Record<string, CapturedTabRecord> | undefined) ?? {};
}

async function writeSessionMap(map: Record<string, CapturedTabRecord>): Promise<void> {
  await chrome.storage.session.set({ [SESSION_KEY]: map });
}

async function updateBadge(
  tabId: number,
  attached: boolean,
  bypassed: boolean,
  recording = false,
): Promise<void> {
  try {
    if (!attached) {
      await chrome.action.setBadgeText({ tabId, text: '' });
      return;
    }
    if (recording) {
      await chrome.action.setBadgeText({ tabId, text: 'REC' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#ff3b30' });
      return;
    }
    await chrome.action.setBadgeText({ tabId, text: bypassed ? 'OFF' : 'DSP' });
    await chrome.action.setBadgeBackgroundColor({
      tabId,
      color: bypassed ? '#64748b' : '#007aff',
    });
  } catch {
    /* tab may already be closed */
  }
}

async function notifyTabHud(tabId: number, title: string, subtitle: string, active: boolean) {
  const state = await loadStudioState();
  if (!state.preferences.showHudToasts) return;
  const msg: HudToastMessage = { event: 'audio-studio:hud', title, subtitle, active };
  await chrome.tabs.sendMessage(tabId, msg).catch(() => undefined);
}

async function syncTabTempo(tabId: number, dsp: DspConfig): Promise<void> {
  const tempo = !dsp.bypassed && dsp.pitch.enabled ? dsp.pitch.tempo : 1;
  const msg: TempoControlMessage = { event: 'audio-studio:tempo', tempo };
  await chrome.tabs.sendMessage(tabId, msg).catch(() => undefined);
}

async function getTabMeta(tabId: number): Promise<{ host: string; title: string }> {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return {
    host: extractSiteHost(tab?.url),
    title: tab?.title ?? 'Вкладка',
  };
}

function isInNightWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return true;
  if (startHour < endHour) return hour >= startHour && hour < endHour;
  return hour >= startHour || hour < endHour;
}

async function evaluateNightSchedule(): Promise<void> {
  const state = await loadStudioState();
  const sched = state.preferences.nightSchedule;
  const stored = await chrome.storage.local.get(NIGHT_META_KEY);
  const meta = (stored[NIGHT_META_KEY] as NightRuntimeMeta | undefined) ?? {
    active: false,
    previousPresetId: 'factory-flat',
  };

  if (!sched.enabled) {
    if (meta.active) {
      await chrome.storage.local.set({ [NIGHT_META_KEY]: { ...meta, active: false } });
    }
    return;
  }

  const nowHour = new Date().getHours();
  const shouldBeNight = isInNightWindow(nowHour, sched.startHour, sched.endHour);

  if (shouldBeNight && !meta.active) {
    const t = createTranslator(state.preferences.locale);
    const prevId =
      state.activePresetId !== 'factory-night' ? state.activePresetId : meta.previousPresetId;
    await chrome.storage.local.set({
      [NIGHT_META_KEY]: { active: true, previousPresetId: prevId },
    });
    const nightPreset = findPresetById(state.customPresets, 'factory-night');
    if (nightPreset) {
      const sessions = await readSessionMap();
      for (const rec of Object.values(sessions)) {
        if (rec.state === 'active') {
          await applyPresetToTab(rec.tabId, nightPreset.id);
          await notifyTabHud(
            rec.tabId,
            t('Scheduled Night Mode', 'Ночной режим (по расписанию)'),
            t('Night Mode + Brickwall Limiter enabled', 'Включён Night Mode + Brickwall Limiter'),
            true,
          );
        }
      }
      await saveCurrentDsp(structuredClone(nightPreset.dsp), nightPreset.id);
    }
  } else if (!shouldBeNight && meta.active) {
    const t = createTranslator(state.preferences.locale);
    await chrome.storage.local.set({ [NIGHT_META_KEY]: { ...meta, active: false } });
    const restore = findPresetById(state.customPresets, meta.previousPresetId);
    if (restore) {
      const sessions = await readSessionMap();
      for (const rec of Object.values(sessions)) {
        if (rec.state === 'active') {
          await applyPresetToTab(rec.tabId, restore.id);
          await notifyTabHud(
            rec.tabId,
            t('Daytime Mode Restored', 'Дневной режим восстановлен'),
            t(`Restored preset "${restore.name}"`, `Возвращён пресет «${restore.name}»`),
            true,
          );
        }
      }
      await saveCurrentDsp(structuredClone(restore.dsp), restore.id);
    }
  }
}

async function resolveInitialDspForHost(host: string): Promise<{
  dsp: DspConfig;
  activePresetId: string;
}> {
  const state = await loadStudioState();
  const sched = state.preferences.nightSchedule;
  if (sched.enabled && isInNightWindow(new Date().getHours(), sched.startHour, sched.endHour)) {
    const nightPreset = findPresetById(state.customPresets, 'factory-night');
    if (nightPreset) {
      return { dsp: structuredClone(nightPreset.dsp), activePresetId: nightPreset.id };
    }
  }
  const siteProfile = host ? state.siteProfiles[host] : undefined;
  if (siteProfile?.enabled && siteProfile.presetId !== state.activePresetId) {
    const preset = findPresetById(state.customPresets, siteProfile.presetId);
    if (preset) {
      return { dsp: structuredClone(preset.dsp), activePresetId: preset.id };
    }
  }
  return { dsp: structuredClone(state.currentDsp), activePresetId: state.activePresetId };
}

async function buildTabInfo(tabId: number): Promise<AttachedTabInfo> {
  const [{ host, title }, sessions, state] = await Promise.all([
    getTabMeta(tabId),
    readSessionMap(),
    loadStudioState(),
  ]);
  const rec = sessions[String(tabId)];
  let attached = rec?.state === 'active';
  let recording = false;

  if (attached) {
    try {
      const liveIds = await sendToOffscreen('offscreen:list', {});
      if (!liveIds.includes(tabId)) {
        attached = false;
        Reflect.deleteProperty(sessions, String(tabId));
        await writeSessionMap(sessions);
        await updateBadge(tabId, false, false);
      } else {
        recording = await sendToOffscreen('offscreen:record-status', { tabId }).catch(() => false);
      }
    } catch {
      attached = false;
    }
  }

  const siteProfile = host ? (state.siteProfiles[host] ?? null) : null;
  if (attached && rec) {
    return {
      tabId,
      host,
      title,
      attached: true,
      recording,
      activePresetId: rec.activePresetId,
      dsp: rec.dsp,
      siteProfile,
    };
  }

  const initial = await resolveInitialDspForHost(host);
  return {
    tabId,
    host,
    title,
    attached: false,
    recording: false,
    activePresetId: initial.activePresetId,
    dsp: initial.dsp,
    siteProfile,
  };
}

async function attachTab(tabId: number, providedStreamId?: string): Promise<AttachedTabInfo> {
  const sessions = await readSessionMap();
  const key = String(tabId);
  const existing = sessions[key];
  if (existing?.state === 'starting' || existing?.state === 'stopping') {
    return buildTabInfo(tabId);
  }
  if (existing?.state === 'active') {
    const info = await buildTabInfo(tabId);
    if (info.attached) return info;
  }

  const { host } = await getTabMeta(tabId);
  const { dsp, activePresetId } = await resolveInitialDspForHost(host);

  sessions[key] = { tabId, host, activePresetId, dsp, state: 'starting' };
  await writeSessionMap(sessions);

  try {
    const streamId =
      providedStreamId ??
      (await new Promise<string>((resolve, reject) => {
        chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (id) => {
          const err = chrome.runtime.lastError;
          if (err) reject(new Error(err.message));
          else if (!id) reject(new Error('Не удалось захватить аудиопоток этой вкладки.'));
          else resolve(id);
        });
      }));

    await ensureOffscreenAudioHost();
    await sendToOffscreen('offscreen:attach', { tabId, streamId, dsp });

    const latest = await readSessionMap();
    latest[key] = { tabId, host, activePresetId, dsp, state: 'active' };
    await writeSessionMap(latest);
    await updateBadge(tabId, true, dsp.bypassed);
    await syncTabTempo(tabId, dsp);
    return await buildTabInfo(tabId);
  } catch (error) {
    const latest = await readSessionMap();
    Reflect.deleteProperty(latest, key);
    await writeSessionMap(latest);
    await updateBadge(tabId, false, false);
    throw error;
  }
}

async function detachTab(tabId: number): Promise<void> {
  const sessions = await readSessionMap();
  const key = String(tabId);
  const existing = sessions[key];
  if (existing) {
    existing.state = 'stopping';
    await writeSessionMap(sessions);
  }
  try {
    await sendToOffscreen('offscreen:detach', { tabId });
  } catch {
    /* offscreen may already be closed */
  }
  const latest = await readSessionMap();
  Reflect.deleteProperty(latest, key);
  await writeSessionMap(latest);
  await updateBadge(tabId, false, false);
  const resetTempo: TempoControlMessage = { event: 'audio-studio:tempo', tempo: 1 };
  await chrome.tabs.sendMessage(tabId, resetTempo).catch(() => undefined);
}

async function updateTabDsp(tabId: number, dsp: DspConfig, activePresetId?: string): Promise<void> {
  const sessions = await readSessionMap();
  const rec = sessions[String(tabId)];
  if (rec?.state === 'active') {
    rec.dsp = dsp;
    if (activePresetId !== undefined) rec.activePresetId = activePresetId;
    await writeSessionMap(sessions);
    await sendToOffscreen('offscreen:update-dsp', { tabId, dsp }).catch(() => undefined);
    const recording = await sendToOffscreen('offscreen:record-status', { tabId }).catch(
      () => false,
    );
    await updateBadge(tabId, true, dsp.bypassed, recording);
    await syncTabTempo(tabId, dsp);
  }
  await saveCurrentDsp(dsp, activePresetId);
}

async function setTabVolume(tabId: number, volumePct: number): Promise<void> {
  const clamped = Math.max(0, Math.min(300, Math.round(volumePct)));
  const sessions = await readSessionMap();
  const rec = sessions[String(tabId)];
  if (rec?.state === 'active') {
    rec.dsp = { ...rec.dsp, volumePct: clamped };
    await writeSessionMap(sessions);
    await sendToOffscreen('offscreen:update-dsp', { tabId, dsp: rec.dsp }).catch(() => undefined);
  }
}

async function listAudibleTabs(): Promise<AudibleTabInfo[]> {
  const [tabs, sessions] = await Promise.all([chrome.tabs.query({}), readSessionMap()]);
  const liveIds = await sendToOffscreen('offscreen:list', {}).catch(() => [] as number[]);
  const liveSet = new Set(liveIds);

  const items: AudibleTabInfo[] = [];
  for (const tab of tabs) {
    if (tab.id === undefined) continue;
    const rec = sessions[String(tab.id)];
    const attached = rec?.state === 'active' && liveSet.has(tab.id);
    if (!tab.audible && !attached) continue;
    const recording = attached
      ? await sendToOffscreen('offscreen:record-status', { tabId: tab.id }).catch(() => false)
      : false;
    items.push({
      tabId: tab.id,
      host: extractSiteHost(tab.url),
      title: tab.title ?? 'Вкладка',
      audible: Boolean(tab.audible),
      muted: Boolean(tab.mutedInfo?.muted),
      attached,
      recording,
      volumePct: attached && rec ? rec.dsp.volumePct : 100,
      activePresetId: attached && rec ? rec.activePresetId : 'factory-flat',
    });
  }
  return items;
}

async function startTabRecording(tabId: number): Promise<boolean> {
  const state = await loadStudioState();
  const t = createTranslator(state.preferences.locale);
  const info = await buildTabInfo(tabId);
  if (!info.attached) {
    await attachTab(tabId);
  }
  await sendToOffscreen('offscreen:record-start', { tabId });
  await updateBadge(tabId, true, info.dsp.bypassed, true);
  await notifyTabHud(
    tabId,
    t('Pulse+ Recording (REC)', 'Pulse+ Запись (REC)'),
    t('Recording processed tab audio', 'Записывается обработанный звук вкладки'),
    true,
  );
  return true;
}

async function stopTabRecording(tabId: number): Promise<RecordingResult> {
  const state = await loadStudioState();
  const t = createTranslator(state.preferences.locale);
  const res = await sendToOffscreen('offscreen:record-stop', { tabId });
  const sessions = await readSessionMap();
  const rec = sessions[String(tabId)];
  await updateBadge(tabId, rec?.state === 'active', Boolean(rec?.dsp.bypassed), false);

  await chrome.downloads.download({
    url: res.blobUrl,
    filename: res.filename,
    saveAs: false,
    conflictAction: 'uniquify',
  });
  await notifyTabHud(
    tabId,
    t('Recording Saved', 'Запись сохранена'),
    `${res.filename} (${Math.round(res.durationMs / 1000)}${t('s', ' с')})`,
    true,
  );
  return { filename: res.filename, durationMs: res.durationMs, bytes: res.bytes };
}

async function applyPresetToTab(tabId: number, presetId: string): Promise<AttachedTabInfo> {
  const state = await loadStudioState();
  const preset = findPresetById(state.customPresets, presetId);
  if (!preset) throw new Error('Preset not found.');
  const dsp = structuredClone(preset.dsp);
  await updateTabDsp(tabId, dsp, preset.id);
  return buildTabInfo(tabId);
}

async function toggleBypassOnTab(tabId: number): Promise<AttachedTabInfo> {
  const state = await loadStudioState();
  const t = createTranslator(state.preferences.locale);
  const info = await buildTabInfo(tabId);
  if (!info.attached) {
    const attached = await attachTab(tabId);
    await notifyTabHud(
      tabId,
      t('Pulse+ Enabled', 'Pulse+ включён'),
      t('DSP is active on this tab', 'DSP активен на этой вкладке'),
      true,
    );
    return attached;
  }
  const nextDsp: DspConfig = { ...info.dsp, bypassed: !info.dsp.bypassed };
  await updateTabDsp(tabId, nextDsp);
  await notifyTabHud(
    tabId,
    nextDsp.bypassed
      ? t('DSP: Bypass (Off)', 'DSP: Bypass (выкл)')
      : t('DSP: Active', 'DSP: Активен'),
    nextDsp.bypassed
      ? t('Clean audio without processing', 'Чистый звук без обработки')
      : t('Studio processing enabled', 'Студийная обработка включена'),
    !nextDsp.bypassed,
  );
  return buildTabInfo(tabId);
}

function isBackgroundRequest(message: unknown): message is BackgroundRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    !('target' in message) &&
    typeof message.type === 'string'
  );
}

async function handleRequest(message: BackgroundRequest): Promise<unknown> {
  switch (message.type) {
    case 'tab:attach':
      return attachTab(message.payload.tabId, message.payload.streamId);
    case 'tab:detach':
      await detachTab(message.payload.tabId);
      return undefined;
    case 'tab:update-dsp':
      await updateTabDsp(
        message.payload.tabId,
        message.payload.dsp,
        message.payload.activePresetId,
      );
      return undefined;
    case 'tab:get-state':
      return buildTabInfo(message.payload.tabId);
    case 'tab:list-attached': {
      const sessions = await readSessionMap();
      const ids = Object.values(sessions)
        .filter((s) => s.state === 'active')
        .map((s) => s.tabId);
      return Promise.all(
        ids.map(async (id) => {
          const meta = await getTabMeta(id);
          return { tabId: id, host: meta.host, title: meta.title };
        }),
      );
    }
    case 'tab:list-audible':
      return listAudibleTabs();
    case 'tab:set-mute':
      await chrome.tabs.update(message.payload.tabId, { muted: message.payload.muted });
      return undefined;
    case 'tab:set-volume':
      await setTabVolume(message.payload.tabId, message.payload.volumePct);
      return undefined;
    case 'tab:apply-preset':
      return applyPresetToTab(message.payload.tabId, message.payload.presetId);
    case 'tab:toggle-bypass':
      return toggleBypassOnTab(message.payload.tabId);
    case 'tab:record-start':
      return startTabRecording(message.payload.tabId);
    case 'tab:record-stop':
      return stopTabRecording(message.payload.tabId);
    case 'schedule:refresh':
      await evaluateNightSchedule();
      return undefined;
    case 'airpods:request':
      return sendAirPodsNativeRequest(message.payload);
  }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isBackgroundRequest(message) || sender.id !== chrome.runtime.id) return false;

  void (async () => {
    let response: Envelope<unknown>;
    try {
      const data = await handleRequest(message);
      response = { ok: true, data };
    } catch (error) {
      response = { ok: false, error: errorMessage(error) };
    }
    sendResponse(response);
  })();
  return true;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (tab?.id === undefined) return;
  const tabId = tab.id;
  void (async () => {
    try {
      if (command === 'toggle-dsp') {
        await toggleBypassOnTab(tabId);
        return;
      }
      if (command === 'next-preset' || command === 'prev-preset') {
        const state = await loadStudioState();
        const all = getAllPresets(state.customPresets);
        if (all.length === 0) return;
        const info = await buildTabInfo(tabId);
        const currentIdx = all.findIndex((p) => p.id === info.activePresetId);
        const delta = command === 'next-preset' ? 1 : -1;
        const nextIdx = (currentIdx + delta + all.length) % all.length;
        const nextPreset = all[nextIdx]!;
        const t = createTranslator(state.preferences.locale);
        await applyPresetToTab(tabId, nextPreset.id);
        await notifyTabHud(
          tabId,
          `${t('Preset', 'Пресет')}: ${nextPreset.name}`,
          info.attached
            ? t('Applied in real time', 'Применено в реальном времени')
            : t('Open Pulse+ to activate this tab', 'Откройте Pulse+ для активации вкладки'),
          info.attached && !nextPreset.dsp.bypassed,
        );
      }
    } catch (error) {
      console.warn('[Pulse+] Command failed:', error);
    }
  })();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!changeInfo.url && changeInfo.status !== 'complete') return;
  void (async () => {
    const sessions = await readSessionMap();
    const rec = sessions[String(tabId)];
    if (rec?.state !== 'active') return;
    const host = extractSiteHost(tab.url);
    if (!host || host === rec.host) return;
    rec.host = host;
    const state = await loadStudioState();
    const profile = state.siteProfiles[host];
    if (profile?.enabled) {
      const preset = findPresetById(state.customPresets, profile.presetId);
      if (preset) {
        rec.activePresetId = preset.id;
        rec.dsp = structuredClone(preset.dsp);
        await sendToOffscreen('offscreen:update-dsp', { tabId, dsp: rec.dsp }).catch(
          () => undefined,
        );
        const t = createTranslator(state.preferences.locale);
        await notifyTabHud(
          tabId,
          `${t('Site profile', 'Профиль сайта')}: ${host}`,
          t(`Preset "${preset.name}"`, `Пресет «${preset.name}»`),
          true,
        );
      }
    }
    await writeSessionMap(sessions);
  })();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void detachTab(tabId);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === NIGHT_ALARM_NAME) {
    void evaluateNightSchedule();
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    await saveStudioState(await loadStudioState());
    await chrome.alarms.create(NIGHT_ALARM_NAME, { periodInMinutes: 15 });
    await evaluateNightSchedule();
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    await chrome.alarms.create(NIGHT_ALARM_NAME, { periodInMinutes: 15 });
    await evaluateNightSchedule();
  })();
});
