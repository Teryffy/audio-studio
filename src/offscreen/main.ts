import { AudioEngineManager } from '@/audio-engine/manager';
import {
  errorMessage,
  METER_PORT_NAME,
  type Envelope,
  type MeterPortMessage,
  type OffscreenRequest,
} from '@/services/messages';

const engine = new AudioEngineManager();

function isOffscreenRequest(message: unknown): message is OffscreenRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'target' in message &&
    message.target === 'offscreen' &&
    'type' in message &&
    typeof message.type === 'string'
  );
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isOffscreenRequest(message) || sender.id !== chrome.runtime.id) return false;

  void (async () => {
    let response: Envelope<unknown>;
    try {
      switch (message.type) {
        case 'offscreen:attach': {
          const { tabId, streamId, dsp } = message.payload;
          await engine.attach(tabId, streamId, dsp);
          response = { ok: true, data: undefined };
          break;
        }
        case 'offscreen:detach': {
          await engine.detach(message.payload.tabId);
          response = { ok: true, data: undefined };
          break;
        }
        case 'offscreen:update-dsp': {
          engine.updateDsp(message.payload.tabId, message.payload.dsp);
          response = { ok: true, data: undefined };
          break;
        }
        case 'offscreen:list': {
          response = { ok: true, data: engine.listTabIds() };
          break;
        }
        case 'offscreen:record-start': {
          engine.startRecording(message.payload.tabId);
          response = { ok: true, data: undefined };
          break;
        }
        case 'offscreen:record-stop': {
          response = { ok: true, data: await engine.stopRecording(message.payload.tabId) };
          break;
        }
        case 'offscreen:record-status': {
          response = { ok: true, data: engine.isRecording(message.payload.tabId) };
          break;
        }
      }
    } catch (error) {
      response = { ok: false, error: errorMessage(error) };
    }
    sendResponse(response);
  })();

  return true;
});

/**
 * Streams live 60 FPS FFT + Oscilloscope + Dynamics meter snapshots to connected UI ports.
 *
 * IMPORTANT: Uses `setInterval` (NOT `requestAnimationFrame`), because Chromium suspends
 * `requestAnimationFrame` to 0 FPS inside invisible Offscreen Documents.
 */
interface Subscriber {
  port: chrome.runtime.Port;
  tabId: number;
  fps: 30 | 60;
  lastSent: number;
}

const subscribers = new Set<Subscriber>();
let timerId: number | null = null;

function tick(): void {
  if (subscribers.size === 0) {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    return;
  }

  const now = performance.now();
  for (const sub of [...subscribers]) {
    if (sub.tabId < 0) continue;
    const interval = sub.fps === 30 ? 30 : 14;
    if (now - sub.lastSent < interval) continue;
    const snapshot = engine.sampleMeters(sub.tabId);
    if (!snapshot) continue;
    sub.lastSent = now;
    try {
      const msg: MeterPortMessage = { type: 'meters', tabId: sub.tabId, snapshot };
      sub.port.postMessage(msg);
    } catch {
      subscribers.delete(sub);
    }
  }
}

function ensureLoop(): void {
  if (timerId === null && subscribers.size > 0) {
    timerId = window.setInterval(tick, 16);
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== METER_PORT_NAME) return;
  const sub: Subscriber = { port, tabId: -1, fps: 60, lastSent: 0 };
  subscribers.add(sub);

  port.onMessage.addListener((msg: unknown) => {
    const parsed = msg as Partial<MeterPortMessage>;
    if (parsed.type === 'subscribe' && typeof parsed.tabId === 'number') {
      sub.tabId = parsed.tabId;
      sub.fps = parsed.fps === 30 ? 30 : 60;
      sub.lastSent = 0;
      ensureLoop();
      tick();
    }
  });

  port.onDisconnect.addListener(() => {
    subscribers.delete(sub);
    if (subscribers.size === 0 && timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  });
});
