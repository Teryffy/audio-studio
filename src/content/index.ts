import type { HudToastMessage, TempoControlMessage } from '@/services/messages';

const HOST_TAG = 'audio-studio-hud';
let hostEl: HTMLElement | null = null;
let hideTimer: number | undefined;

const HUD_CSS = `
:host { all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
.hud {
  position: fixed;
  top: 22px;
  right: 22px;
  min-width: 220px;
  max-width: 340px;
  padding: 11px 16px;
  border-radius: 18px;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif;
  background: rgba(255, 255, 255, 0.78);
  color: #0f172a;
  backdrop-filter: blur(26px) saturate(190%);
  -webkit-backdrop-filter: blur(26px) saturate(190%);
  border: 1px solid rgba(255, 255, 255, 0.78);
  box-shadow: 0 18px 46px rgba(15, 23, 42, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.9);
  display: flex;
  align-items: center;
  gap: 11px;
  opacity: 0;
  transform: translateY(-8px) scale(0.95);
  transition: opacity 200ms cubic-bezier(0.22, 1.18, 0.36, 1), transform 220ms cubic-bezier(0.22, 1.18, 0.36, 1);
}
@media (prefers-color-scheme: dark) {
  .hud {
    background: rgba(28, 31, 42, 0.84);
    color: rgba(255, 255, 255, 0.95);
    border-color: rgba(255, 255, 255, 0.16);
    box-shadow: 0 22px 54px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  }
}
.hud[data-open='true'] { opacity: 1; transform: translateY(0) scale(1); }
.dot {
  width: 10px; height: 10px; border-radius: 999px; flex-shrink: 0;
  background: #64748b;
}
.dot[data-active='true'] { background: #30d158; box-shadow: 0 0 12px rgba(48, 209, 88, 0.65); }
.body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.title { font-size: 13px; font-weight: 600; letter-spacing: -0.01em; }
.sub { font-size: 11.5px; opacity: 0.68; }
`;

function showHud(msg: HudToastMessage): void {
  if (!hostEl) {
    hostEl = document.createElement(HOST_TAG);
    hostEl.style.cssText =
      'all:initial;position:fixed;inset:0;width:0;height:0;pointer-events:none;z-index:2147483647;';
    const shadow = hostEl.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = HUD_CSS;
    const card = document.createElement('div');
    card.className = 'hud';
    card.setAttribute('role', 'status');
    shadow.append(style, card);
    (document.documentElement || document.body)?.appendChild(hostEl);
  }
  const card = hostEl.shadowRoot?.querySelector<HTMLDivElement>('.hud');
  if (!card) return;
  card.textContent = '';

  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.dataset.active = String(msg.active);

  const body = document.createElement('div');
  body.className = 'body';
  const title = document.createElement('div');
  title.className = 'title';
  title.textContent = msg.title;
  body.appendChild(title);

  if (msg.subtitle) {
    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = msg.subtitle;
    body.appendChild(sub);
  }

  card.append(dot, body);
  requestAnimationFrame(() => {
    card.dataset.open = 'true';
  });

  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    card.dataset.open = 'false';
  }, 2200);
}

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (typeof message !== 'object' || message === null || !('event' in message)) return false;
  if (message.event === 'audio-studio:hud') {
    showHud(message as HudToastMessage);
  } else if (message.event === 'audio-studio:tempo') {
    const { tempo } = message as TempoControlMessage;
    const rate = Math.max(0.5, Math.min(2, Number.isFinite(tempo) ? tempo : 1));
    for (const el of document.querySelectorAll<HTMLMediaElement>('video, audio')) {
      el.playbackRate = rate;
    }
  }
  return false;
});
