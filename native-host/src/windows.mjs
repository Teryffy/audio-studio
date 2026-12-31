import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CLI_TIMEOUT_MS, resolveCliBinary, runCli } from './execCli.mjs';
import { ALLOWED_MODES, buildResponse } from './protocol.mjs';

const ALLOWED_BINARIES = ['librepods-ctl.exe', 'librepods-ctl'];

const PROTOCOL_TO_WIN_ARG = Object.freeze({
  off: 'noise:off',
  transparency: 'noise:transparency',
  adaptive: 'noise:adaptive',
  anc: 'noise:anc',
});

function defaultWindowsCandidates() {
  const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

  return [
    join(localAppData, 'LibrePods', 'librepods-ctl.exe'),
    join(programFiles, 'LibrePods', 'librepods-ctl.exe'),
    join(programFilesX86, 'LibrePods', 'librepods-ctl.exe'),
  ];
}

function buildMissingCliResponse() {
  return buildResponse({
    ok: false,
    mode: null,
    conversationAwareness: null,
    supportedModes: [],
    errorCode: 'NO_CLI',
    error:
      'CLI librepods-ctl.exe не найден. Установите LibrePods для Windows (github.com/raab-ing/librepods-windows).',
    conversationAwarenessSupported: false,
    canReadStatus: false,
    platform: 'win32',
  });
}

/**
 * Windows adapter backed by `librepods-ctl.exe` from `raab-ing/librepods-windows`.
 *
 * Verified against upstream source (`windows/shared/librepods-ctl.cpp` & `windows/main.cpp`):
 * - `librepods-ctl` writes a single command to the `librepods_server` named pipe and exits
 *   without reading any reply. It CANNOT read back the active listening mode, connection state,
 *   or Conversation Awareness state.
 * - `librepods-ctl` has NO public command for Conversation Awareness (only `noise:off`,
 *   `noise:anc`, `noise:transparency`, `noise:adaptive`).
 *
 * Therefore this adapter never fabricates mode/CA status (`mode: null`, `conversationAwareness: null`,
 * `canReadStatus: false`, `conversationAwarenessSupported: false`).
 */
export function createWindowsAdapter(options = {}) {
  const exec = options.runCli ?? runCli;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS;
  const resolveBinary =
    options.resolveBinary ??
    (() =>
      resolveCliBinary(
        defaultWindowsCandidates(),
        ALLOWED_BINARIES,
        options.cliPath ?? process.env.PULSE_AIRPODS_CLI_PATH,
        'win32',
      ));

  async function getStatus() {
    const binary = resolveBinary();
    if (!binary) return buildMissingCliResponse();

    return buildResponse({
      ok: true,
      mode: null,
      conversationAwareness: null,
      supportedModes: [...ALLOWED_MODES],
      error: null,
      errorCode: null,
      deviceName: null,
      conversationAwarenessSupported: false,
      canReadStatus: false,
      platform: 'win32',
    });
  }

  async function setMode(mode) {
    const binary = resolveBinary();
    if (!binary) return buildMissingCliResponse();

    const arg = PROTOCOL_TO_WIN_ARG[mode];
    if (!arg) {
      return buildResponse({
        ok: false,
        supportedModes: [...ALLOWED_MODES],
        errorCode: 'BAD_REQUEST',
        error: 'Недопустимый режим шумоподавления.',
        conversationAwarenessSupported: false,
        canReadStatus: false,
        platform: 'win32',
      });
    }

    const res = await exec(binary, [arg], timeoutMs);
    if (res.notFound) return buildMissingCliResponse();
    if (res.timedOut) {
      return buildResponse({
        ok: false,
        supportedModes: [...ALLOWED_MODES],
        errorCode: 'TIMEOUT',
        error: 'Превышено время ожидания ответа от librepods-ctl.exe.',
        conversationAwarenessSupported: false,
        canReadStatus: false,
        platform: 'win32',
      });
    }

    if (res.exitCode !== 0) {
      const stderr = (res.stderr ?? '').toLowerCase();
      if (stderr.includes('could not connect') || stderr.includes('is it running')) {
        return buildResponse({
          ok: false,
          supportedModes: [...ALLOWED_MODES],
          errorCode: 'APP_NOT_RUNNING',
          error:
            'Не удалось подключиться к LibrePods. Убедитесь, что приложение LibrePods запущено.',
          conversationAwarenessSupported: false,
          canReadStatus: false,
          platform: 'win32',
        });
      }
      return buildResponse({
        ok: false,
        supportedModes: [...ALLOWED_MODES],
        errorCode: 'CLI_ERROR',
        error: 'Ошибка выполнения librepods-ctl.exe.',
        conversationAwarenessSupported: false,
        canReadStatus: false,
        platform: 'win32',
      });
    }

    // Re-read via getStatus() per protocol — stays honest (mode: null since librepods-ctl cannot read state)
    return getStatus();
  }

  async function setConversationAwareness() {
    const binary = resolveBinary();
    if (!binary) return buildMissingCliResponse();

    return buildResponse({
      ok: false,
      mode: null,
      conversationAwareness: null,
      supportedModes: [...ALLOWED_MODES],
      errorCode: 'UNSUPPORTED',
      error: 'librepods-ctl на Windows не поддерживает переключение «Распознавания разговора».',
      conversationAwarenessSupported: false,
      canReadStatus: false,
      platform: 'win32',
    });
  }

  return {
    getStatus,
    setMode,
    setConversationAwareness,
  };
}
