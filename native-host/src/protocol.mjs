/**
 * Shared protocol constants, request validation, and response builders
 * for Native Messaging host `com.audiostudio.airpods`.
 */

export const HOST_NAME = 'com.audiostudio.airpods';

export const ALLOWED_MODES = Object.freeze(['off', 'transparency', 'adaptive', 'anc']);

const MODE_SET = new Set(ALLOWED_MODES);

export function isValidMode(value) {
  return typeof value === 'string' && MODE_SET.has(value);
}

/**
 * Validates and normalizes an untrusted request coming from the browser extension.
 * Only strict allowlisted actions and primitives are accepted.
 */
export function validateRequest(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { valid: false, error: 'Запрос должен быть JSON-объектом.' };
  }

  const action = raw.action;
  if (action === 'getStatus') {
    return { valid: true, request: { action: 'getStatus' } };
  }

  if (action === 'setMode') {
    if (!isValidMode(raw.mode)) {
      return {
        valid: false,
        error: 'Недопустимый режим шумоподавления. Разрешены: off, transparency, adaptive, anc.',
      };
    }
    return { valid: true, request: { action: 'setMode', mode: raw.mode } };
  }

  if (action === 'setConversationAwareness') {
    if (typeof raw.enabled !== 'boolean') {
      return { valid: false, error: 'Поле enabled должно быть логическим (boolean).' };
    }
    return { valid: true, request: { action: 'setConversationAwareness', enabled: raw.enabled } };
  }

  return {
    valid: false,
    error: 'Неизвестная команда. Разрешены: getStatus, setMode, setConversationAwareness.',
  };
}

/**
 * Constructs a standardized response always containing the core protocol contract:
 * `{ ok, mode, conversationAwareness, supportedModes, error }` plus structured UI metadata.
 */
export function buildResponse({
  ok,
  mode = null,
  conversationAwareness = null,
  supportedModes = [],
  error = null,
  errorCode = null,
  deviceName = null,
  conversationAwarenessSupported = false,
  canReadStatus = false,
  platform = process.platform,
}) {
  return {
    ok: Boolean(ok),
    mode: isValidMode(mode) ? mode : null,
    conversationAwareness:
      typeof conversationAwareness === 'boolean' ? conversationAwareness : null,
    supportedModes: Array.isArray(supportedModes) ? supportedModes.filter(isValidMode) : [],
    error: typeof error === 'string' && error.length > 0 ? error : null,
    errorCode: typeof errorCode === 'string' && errorCode.length > 0 ? errorCode : null,
    deviceName: typeof deviceName === 'string' && deviceName.length > 0 ? deviceName : null,
    conversationAwarenessSupported: Boolean(conversationAwarenessSupported),
    canReadStatus: Boolean(canReadStatus),
    platform,
  };
}
