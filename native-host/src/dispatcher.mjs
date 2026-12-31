import { createMacAdapter } from './macos.mjs';
import { buildResponse, validateRequest } from './protocol.mjs';
import { createWindowsAdapter } from './windows.mjs';

export function createAirPodsHandler(options = {}) {
  const platform = options.platform ?? process.platform;

  let adapter = null;
  if (platform === 'darwin') {
    adapter = createMacAdapter(options);
  } else if (platform === 'win32') {
    adapter = createWindowsAdapter(options);
  }

  return async function handleRequest(raw) {
    const checked = validateRequest(raw);
    if (!checked.valid) {
      return buildResponse({
        ok: false,
        errorCode: 'BAD_REQUEST',
        error: checked.error,
        platform,
      });
    }

    if (!adapter) {
      return buildResponse({
        ok: false,
        errorCode: 'UNSUPPORTED_OS',
        error: `Платформа ${platform} не поддерживается. Поддерживаются macOS и Windows.`,
        platform,
      });
    }

    const { request } = checked;
    switch (request.action) {
      case 'getStatus':
        return adapter.getStatus();
      case 'setMode':
        return adapter.setMode(request.mode);
      case 'setConversationAwareness':
        return adapter.setConversationAwareness(request.enabled);
    }
  };
}
