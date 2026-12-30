import type { DspConfig, MeterSnapshot, SiteProfile } from '@/dsp/types';

export interface AttachedTabInfo {
  tabId: number;
  host: string;
  title: string;
  attached: boolean;
  activePresetId: string;
  dsp: DspConfig;
  siteProfile: SiteProfile | null;
}

export interface BackgroundMessages {
  'tab:attach': { req: { tabId: number; streamId?: string }; res: AttachedTabInfo };
  'tab:detach': { req: { tabId: number }; res: undefined };
  'tab:update-dsp': {
    req: { tabId: number; dsp: DspConfig; activePresetId?: string };
    res: undefined;
  };
  'tab:get-state': { req: { tabId: number }; res: AttachedTabInfo };
  'tab:list-attached': {
    req: Record<string, never>;
    res: { tabId: number; host: string; title: string }[];
  };
  'tab:apply-preset': { req: { tabId: number; presetId: string }; res: AttachedTabInfo };
  'tab:toggle-bypass': { req: { tabId: number }; res: AttachedTabInfo };
}

export interface OffscreenMessages {
  'offscreen:attach': { req: { tabId: number; streamId: string; dsp: DspConfig }; res: undefined };
  'offscreen:detach': { req: { tabId: number }; res: undefined };
  'offscreen:update-dsp': { req: { tabId: number; dsp: DspConfig }; res: undefined };
  'offscreen:list': { req: Record<string, never>; res: number[] };
}

export interface HudToastMessage {
  event: 'audio-studio:hud';
  title: string;
  subtitle?: string;
  active: boolean;
}

export interface MeterPortMessage {
  type: 'subscribe' | 'meters';
  tabId: number;
  fps?: 30 | 60;
  snapshot?: MeterSnapshot;
}

export type BackgroundType = keyof BackgroundMessages;
export type BackgroundRequest<K extends BackgroundType = BackgroundType> = {
  [T in K]: { type: T; payload: BackgroundMessages[T]['req'] };
}[K];
export type BackgroundResult<K extends BackgroundType> = BackgroundMessages[K]['res'];

export type OffscreenType = keyof OffscreenMessages;
export type OffscreenRequest<K extends OffscreenType = OffscreenType> = {
  [T in K]: { target: 'offscreen'; type: T; payload: OffscreenMessages[T]['req'] };
}[K];
export type OffscreenResult<K extends OffscreenType> = OffscreenMessages[K]['res'];

export type Envelope<T> = { ok: true; data: T } | { ok: false; error: string };

export const METER_PORT_NAME = 'audio-studio:meters';

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : 'Неизвестная ошибка';
}

function unwrap<T>(res: Envelope<T> | undefined): T {
  if (!res) throw new Error('Нет ответа от сервиса Audio Studio.');
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

export async function sendToBackground<K extends BackgroundType>(
  type: K,
  payload: BackgroundMessages[K]['req'],
): Promise<BackgroundResult<K>> {
  const response = await chrome.runtime.sendMessage<
    { type: K; payload: BackgroundMessages[K]['req'] },
    Envelope<BackgroundResult<K>> | undefined
  >({ type, payload });
  return unwrap(response);
}

export async function sendToOffscreen<K extends OffscreenType>(
  type: K,
  payload: OffscreenMessages[K]['req'],
): Promise<OffscreenResult<K>> {
  const response = await chrome.runtime.sendMessage<
    { target: 'offscreen'; type: K; payload: OffscreenMessages[K]['req'] },
    Envelope<OffscreenResult<K>> | undefined
  >({ target: 'offscreen', type, payload });
  return unwrap(response);
}
