import type {
  AirPodsErrorCode,
  AirPodsMode,
  AirPodsNativeRequest,
  AirPodsStatusResponse,
} from '@/services/airpodsTypes';

const NATIVE_HOST_NAME = 'com.audiostudio.airpods';

const VALID_MODES = new Set<AirPodsMode>(['off', 'transparency', 'adaptive', 'anc']);
const VALID_ERROR_CODES = new Set<AirPodsErrorCode>([
  'NO_HOST',
  'NO_CLI',
  'NOT_CONNECTED',
  'APP_NOT_RUNNING',
  'UNSUPPORTED',
  'AMBIGUOUS_DEVICE',
  'NO_OP',
  'BAD_REQUEST',
  'CLI_ERROR',
  'TIMEOUT',
  'UNSUPPORTED_OS',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isAirPodsMode(v: unknown): v is AirPodsMode {
  return typeof v === 'string' && VALID_MODES.has(v as AirPodsMode);
}

function isAirPodsErrorCode(v: unknown): v is AirPodsErrorCode {
  return typeof v === 'string' && VALID_ERROR_CODES.has(v as AirPodsErrorCode);
}

function normalizeNativeResponse(raw: unknown): AirPodsStatusResponse {
  if (!isRecord(raw)) {
    return {
      ok: false,
      mode: null,
      conversationAwareness: null,
      supportedModes: [],
      error: 'Получен некорректный ответ от native-хоста AirPods.',
      errorCode: 'CLI_ERROR',
      deviceName: null,
      conversationAwarenessSupported: false,
      canReadStatus: false,
      platform: null,
    };
  }

  const supportedModes = Array.isArray(raw.supportedModes)
    ? raw.supportedModes.filter(isAirPodsMode)
    : [];

  return {
    ok: raw.ok === true,
    mode: isAirPodsMode(raw.mode) ? raw.mode : null,
    conversationAwareness:
      typeof raw.conversationAwareness === 'boolean' ? raw.conversationAwareness : null,
    supportedModes,
    error: typeof raw.error === 'string' && raw.error.length > 0 ? raw.error : null,
    errorCode: isAirPodsErrorCode(raw.errorCode) ? raw.errorCode : null,
    deviceName:
      typeof raw.deviceName === 'string' && raw.deviceName.length > 0 ? raw.deviceName : null,
    conversationAwarenessSupported: raw.conversationAwarenessSupported === true,
    canReadStatus: raw.canReadStatus === true,
    platform: typeof raw.platform === 'string' ? raw.platform : null,
  };
}

function classifyRuntimeError(rawMessage: string): AirPodsStatusResponse {
  const lower = rawMessage.toLowerCase();
  const isForbidden = lower.includes('forbidden') || lower.includes('allowed_origins');
  const isMissingHost =
    isForbidden ||
    lower.includes('not found') ||
    lower.includes('native host') ||
    lower.includes('exited');

  const error = isForbidden
    ? `Native-хост отклонил ID расширения (${chrome.runtime.id}). Переустановите хост с актуальным ID.`
    : isMissingHost
      ? 'Native-хост com.audiostudio.airpods не установлен. Запустите скрипт установки из папки native-host/scripts/.'
      : rawMessage || 'Не удалось связаться с native-хостом AirPods.';

  return {
    ok: false,
    mode: null,
    conversationAwareness: null,
    supportedModes: [],
    error,
    errorCode: isMissingHost ? 'NO_HOST' : 'CLI_ERROR',
    deviceName: null,
    conversationAwarenessSupported: false,
    canReadStatus: false,
    platform: null,
  };
}

/**
 * Bridges Popup -> Service Worker -> Native Messaging host (`com.audiostudio.airpods`).
 */
export function sendAirPodsNativeRequest(
  request: AirPodsNativeRequest,
): Promise<AirPodsStatusResponse> {
  return new Promise((resolve) => {
    if (typeof chrome.runtime.sendNativeMessage !== 'function') {
      resolve(
        classifyRuntimeError(
          'API Native Messaging недоступен (проверьте разрешение nativeMessaging).',
        ),
      );
      return;
    }

    try {
      chrome.runtime.sendNativeMessage(NATIVE_HOST_NAME, request, (response: unknown) => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          resolve(classifyRuntimeError(lastErr.message ?? 'Native messaging error'));
          return;
        }
        resolve(normalizeNativeResponse(response));
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      resolve(classifyRuntimeError(msg));
    }
  });
}
