import type { DspConfig } from '@/dsp/types';
import {
  errorMessage,
  sendToOffscreen,
  type AttachedTabInfo,
  type BackgroundRequest,
  type Envelope,
  type HudToastMessage,
} from '@/services/messages';
import { extractSiteHost } from '@/services/siteMatcher';
import {
  findPresetById,
  getAllPresets,
  loadStudioState,
  saveCurrentDsp,
  saveStudioState,
} from '@/storage/storage';
import { ensureOffscreenAudioHost } from './offscreen';

interface CapturedTabRecord {
  tabId: number;
  host: string;
  activePresetId: string;
  dsp: DspConfig;
  state: 'starting' | 'active' | 'stopping';
}

const SESSION_KEY = 'capturedTabs';

async function readSessionMap(): Promise<Record<string, CapturedTabRecord>> {
  const stored = await chrome.storage.session.get(SESSION_KEY);
  return (stored[SESSION_KEY] as Record<string, CapturedTabRecord> | undefined) ?? {};
}

async function writeSessionMap(map: Record<string, CapturedTabRecord>): Promise<void> {
  await chrome.storage.session.set({ [SESSION_KEY]: map });
}

async function updateBadge(tabId: number, attached: boolean, bypassed: boolean): Promise<void> {
  try {
    if (!attached) {
      await chrome.action.setBadgeText({ tabId, text: '' });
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

async function getTabMeta(tabId: number): Promise<{ host: string; title: string }> {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return {
    host: extractSiteHost(tab?.url),
    title: tab?.title ?? 'Вкладка',
  };
}

async function resolveInitialDspForHost(host: string): Promise<{
  dsp: DspConfig;
  activePresetId: string;
}> {
  const state = await loadStudioState();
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

  // Cross-check with live offscreen engine in case offscreen was recycled.
  if (attached) {
    try {
      const liveIds = await sendToOffscreen('offscreen:list', {});
      if (!liveIds.includes(tabId)) {
        attached = false;
        Reflect.deleteProperty(sessions, String(tabId));
        await writeSessionMap(sessions);
        await updateBadge(tabId, false, false);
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
}

async function updateTabDsp(tabId: number, dsp: DspConfig, activePresetId?: string): Promise<void> {
  const sessions = await readSessionMap();
  const rec = sessions[String(tabId)];
  if (rec?.state === 'active') {
    rec.dsp = dsp;
    if (activePresetId !== undefined) rec.activePresetId = activePresetId;
    await writeSessionMap(sessions);
    await sendToOffscreen('offscreen:update-dsp', { tabId, dsp }).catch(() => undefined);
    await updateBadge(tabId, true, dsp.bypassed);
  }
  await saveCurrentDsp(dsp, activePresetId);
}

async function applyPresetToTab(tabId: number, presetId: string): Promise<AttachedTabInfo> {
  const state = await loadStudioState();
  const preset = findPresetById(state.customPresets, presetId);
  if (!preset) throw new Error('Пресет не найден.');
  const dsp = structuredClone(preset.dsp);
  await updateTabDsp(tabId, dsp, preset.id);
  return buildTabInfo(tabId);
}

async function toggleBypassOnTab(tabId: number): Promise<AttachedTabInfo> {
  const info = await buildTabInfo(tabId);
  if (!info.attached) {
    const attached = await attachTab(tabId);
    await notifyTabHud(tabId, 'Pulse+ включён', 'DSP активен на этой вкладке', true);
    return attached;
  }
  const nextDsp: DspConfig = { ...info.dsp, bypassed: !info.dsp.bypassed };
  await updateTabDsp(tabId, nextDsp);
  await notifyTabHud(
    tabId,
    nextDsp.bypassed ? 'DSP: Bypass (выкл)' : 'DSP: Активен',
    nextDsp.bypassed ? 'Чистый звук без обработки' : 'Студийная обработка включена',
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
      const list = await Promise.all(
        ids.map(async (id) => {
          const meta = await getTabMeta(id);
          return { tabId: id, host: meta.host, title: meta.title };
        }),
      );
      return list;
    }
    case 'tab:apply-preset':
      return applyPresetToTab(message.payload.tabId, message.payload.presetId);
    case 'tab:toggle-bypass':
      return toggleBypassOnTab(message.payload.tabId);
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

// Keyboard shortcuts: toggle DSP and cycle presets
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
        await applyPresetToTab(tabId, nextPreset.id);
        await notifyTabHud(
          tabId,
          `Пресет: ${nextPreset.name}`,
          info.attached ? 'Применено в реальном времени' : 'Откройте Pulse+ для активации вкладки',
          info.attached && !nextPreset.dsp.bypassed,
        );
      }
    } catch (error) {
      console.warn('[Pulse+] Command failed:', error);
    }
  })();
});

// Auto-apply per-site profile when a captured tab navigates to another site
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
        await notifyTabHud(tabId, `Профиль сайта: ${host}`, `Пресет «${preset.name}»`, true);
      }
    }
    await writeSessionMap(sessions);
  })();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void detachTab(tabId);
});

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    await saveStudioState(await loadStudioState());
  })();
});
