import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CLI_TIMEOUT_MS, resolveCliBinary, runCli } from './execCli.mjs';
import { ALLOWED_MODES, buildResponse } from './protocol.mjs';

const ALLOWED_BINARIES = ['pods-control', 'airpods-control'];

const PROTOCOL_TO_CLI_MODE = Object.freeze({
  off: 'off',
  transparency: 'transparency',
  adaptive: 'adaptive',
  anc: 'noise-cancellation',
});

const CLI_TO_PROTOCOL_MODE = Object.freeze({
  off: 'off',
  transparency: 'transparency',
  adaptive: 'adaptive',
  'noise-cancellation': 'anc',
});

function defaultMacCandidates() {
  const home = homedir();
  return [
    '/opt/homebrew/bin/pods-control',
    '/usr/local/bin/pods-control',
    join(home, '.local', 'bin', 'pods-control'),
    '/opt/homebrew/bin/airpods-control',
    '/usr/local/bin/airpods-control',
  ];
}

function toProtocolMode(cliValue) {
  if (typeof cliValue !== 'string') return null;
  return Object.hasOwn(CLI_TO_PROTOCOL_MODE, cliValue) ? CLI_TO_PROTOCOL_MODE[cliValue] : null;
}

function toProtocolModes(list) {
  if (!Array.isArray(list)) return [];
  const mapped = [];
  for (const item of list) {
    const mode = toProtocolMode(item);
    if (mode && !mapped.includes(mode)) mapped.push(mode);
  }
  return ALLOWED_MODES.filter((m) => mapped.includes(m));
}

function parseJsonOutput(stdout) {
  const trimmed = (stdout ?? '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function isSafeDeviceName(name) {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 128 &&
    !name.startsWith('-') &&
    !name.includes('\0')
  );
}

function buildMissingCliResponse() {
  return buildResponse({
    ok: false,
    errorCode: 'NO_CLI',
    error: 'CLI pods-control не найден. Установите: brew install raulgg/tap/pods-control',
    canReadStatus: true,
    conversationAwarenessSupported: false,
    platform: 'darwin',
  });
}

function mapCliError(parsed, exitCode, fallbackMessage) {
  const token = typeof parsed?.error === 'string' ? parsed.error : null;

  if (token === 'no-device' || exitCode === 1) {
    return {
      errorCode: 'NOT_CONNECTED',
      error: 'AirPods не подключены к macOS.',
    };
  }
  if (token === 'ambiguous-device' || exitCode === 8) {
    return {
      errorCode: 'AMBIGUOUS_DEVICE',
      error:
        'Подключено несколько устройств AirPods/Beats. Выберите нужное устройство выводом звука macOS.',
    };
  }
  if (token === 'unsupported' || exitCode === 4) {
    return {
      errorCode: 'UNSUPPORTED',
      error:
        'Режим или функция не поддерживается наушниками (или отключено «Разрешить выкл.» в настройках macOS).',
    };
  }
  if (token === 'no-op' || exitCode === 3) {
    return {
      errorCode: 'NO_OP',
      error:
        'Наушники не подтвердили изменение. Убедитесь, что AirPods надеты и выбраны как вывод звука.',
    };
  }
  if (token === 'unavailable' || exitCode === 6) {
    return {
      errorCode: 'UNSUPPORTED',
      error:
        'Управление недоступно для текущего маршрута звука (выберите AirPods как устройство вывода macOS).',
    };
  }
  return {
    errorCode: 'CLI_ERROR',
    error: fallbackMessage,
  };
}

/**
 * macOS adapter backed by `pods-control` (`brew install raulgg/tap/pods-control`).
 * Uses only allowlisted commands with `--json` output and re-reads state after every write.
 */
export function createMacAdapter(options = {}) {
  const exec = options.runCli ?? runCli;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS;
  const resolveBinary =
    options.resolveBinary ??
    (() =>
      resolveCliBinary(
        defaultMacCandidates(),
        ALLOWED_BINARIES,
        options.cliPath ?? process.env.PULSE_AIRPODS_CLI_PATH,
        'darwin',
      ));

  async function invoke(binary, args) {
    const res = await exec(binary, args, timeoutMs);
    const parsed = parseJsonOutput(res.stdout);
    return { ...res, parsed };
  }

  /**
   * Probes `status --json` to identify a uniquely selected device when multiple compatible
   * devices are connected, plus initial listeningMode & conversationAwareness snapshot.
   */
  async function readStatusSnapshot(binary) {
    const res = await invoke(binary, ['status', '--json']);
    if (res.timedOut) {
      return { timedOut: true };
    }
    if (res.notFound) {
      return { notFound: true };
    }
    const parsed = res.parsed;
    if (parsed?.error === 'no-device' || res.exitCode === 1) {
      return { noDevice: true };
    }
    if (parsed?.result !== 'ok' || !Array.isArray(parsed.devices) || parsed.devices.length === 0) {
      return { unavailable: true };
    }

    let target;
    if (parsed.devices.length === 1) {
      target = parsed.devices[0];
    } else {
      const selectedOutputs = parsed.devices.filter((d) => d?.isSelectedAudioOutput === true);
      if (selectedOutputs.length === 1) {
        target = selectedOutputs[0];
      } else {
        return { ambiguous: true };
      }
    }

    const hasCaKey = Object.hasOwn(target, 'conversationAwareness');
    const rawCa = hasCaKey ? target.conversationAwareness : undefined;
    const caValue = rawCa === 'on' ? true : rawCa === 'off' ? false : null;

    return {
      ok: true,
      deviceName: isSafeDeviceName(target.device) ? target.device : null,
      disambiguate: parsed.devices.length > 1 && isSafeDeviceName(target.device),
      mode: toProtocolMode(target.listeningMode),
      caKnownUnsupported: !hasCaKey,
      caValue,
    };
  }

  async function getStatus() {
    const binary = resolveBinary();
    if (!binary) return buildMissingCliResponse();

    const snap = await readStatusSnapshot(binary);
    if (snap.notFound) return buildMissingCliResponse();
    if (snap.timedOut) {
      return buildResponse({
        ok: false,
        errorCode: 'TIMEOUT',
        error: 'Превышено время ожидания ответа от pods-control.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }
    if (snap.noDevice) {
      return buildResponse({
        ok: false,
        errorCode: 'NOT_CONNECTED',
        error: 'AirPods не подключены к macOS.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }
    if (snap.ambiguous) {
      return buildResponse({
        ok: false,
        errorCode: 'AMBIGUOUS_DEVICE',
        error:
          'Подключено несколько устройств AirPods/Beats. Выберите нужные AirPods выводом звука в macOS.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    const devicePrefix = snap.disambiguate && snap.deviceName ? ['--device', snap.deviceName] : [];

    // Authoritative supported modes & current listening mode
    const listRes = await invoke(binary, [...devicePrefix, 'listening-mode', 'list', '--json']);
    if (listRes.notFound) return buildMissingCliResponse();
    if (listRes.timedOut) {
      return buildResponse({
        ok: false,
        errorCode: 'TIMEOUT',
        error: 'Превышено время ожидания ответа от pods-control.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    if (listRes.exitCode !== 0 || listRes.parsed?.result !== 'ok') {
      const mapped = mapCliError(
        listRes.parsed,
        listRes.exitCode,
        'Не удалось прочитать режимы шумоподавления через pods-control.',
      );
      return buildResponse({
        ok: false,
        errorCode: mapped.errorCode,
        error: mapped.error,
        deviceName: snap.deviceName ?? null,
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    const supportedModes = toProtocolModes(listRes.parsed.supportedListeningModes);
    let mode = toProtocolMode(listRes.parsed.listeningMode) ?? snap.mode ?? null;
    const deviceName =
      (typeof listRes.parsed.device === 'string' && listRes.parsed.device) ||
      snap.deviceName ||
      null;

    // If list didn't include current mode, try explicit get
    if (mode === null) {
      const getRes = await invoke(binary, [...devicePrefix, 'listening-mode', 'get', '--json']);
      if (getRes.exitCode === 0 && getRes.parsed?.result === 'ok') {
        mode = toProtocolMode(getRes.parsed.listeningMode);
      }
    }

    // Resolve Conversation Awareness without guessing
    let conversationAwareness = snap.caValue ?? null;
    let conversationAwarenessSupported = false;

    if (snap.caKnownUnsupported) {
      conversationAwareness = null;
      conversationAwarenessSupported = false;
    } else if (typeof conversationAwareness === 'boolean') {
      conversationAwarenessSupported = true;
    } else {
      const caRes = await invoke(binary, [
        ...devicePrefix,
        'conversation-awareness',
        'get',
        '--json',
      ]);
      if (caRes.exitCode === 0 && caRes.parsed?.result === 'ok') {
        const raw = caRes.parsed.conversationAwareness;
        if (raw === 'on' || raw === 'off') {
          conversationAwareness = raw === 'on';
          conversationAwarenessSupported = true;
        }
      } else {
        conversationAwareness = null;
        conversationAwarenessSupported = false;
      }
    }

    return buildResponse({
      ok: true,
      mode,
      conversationAwareness,
      supportedModes,
      error: null,
      errorCode: null,
      deviceName,
      conversationAwarenessSupported,
      canReadStatus: true,
      platform: 'darwin',
    });
  }

  async function setMode(mode) {
    const binary = resolveBinary();
    if (!binary) return buildMissingCliResponse();

    const cliMode = PROTOCOL_TO_CLI_MODE[mode];
    if (!cliMode) {
      return buildResponse({
        ok: false,
        errorCode: 'BAD_REQUEST',
        error: 'Недопустимый режим шумоподавления.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    const snap = await readStatusSnapshot(binary);
    if (snap.notFound) return buildMissingCliResponse();
    if (snap.noDevice) {
      return buildResponse({
        ok: false,
        errorCode: 'NOT_CONNECTED',
        error: 'AirPods не подключены к macOS.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }
    if (snap.ambiguous) {
      return buildResponse({
        ok: false,
        errorCode: 'AMBIGUOUS_DEVICE',
        error: 'Подключено несколько устройств AirPods/Beats. Выберите нужное выводом звука macOS.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    const devicePrefix = snap.disambiguate && snap.deviceName ? ['--device', snap.deviceName] : [];
    const setRes = await invoke(binary, [
      ...devicePrefix,
      'listening-mode',
      'set',
      cliMode,
      '--json',
    ]);

    if (setRes.notFound) return buildMissingCliResponse();
    if (setRes.timedOut) {
      return buildResponse({
        ok: false,
        errorCode: 'TIMEOUT',
        error: 'Превышено время ожидания при смене режима AirPods.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    // Always re-read live state after any write attempt
    const fresh = await getStatus();

    if (setRes.exitCode !== 0 || setRes.parsed?.result !== 'ok') {
      const mapped = mapCliError(
        setRes.parsed,
        setRes.exitCode,
        'Не удалось переключить режим шумоподавления.',
      );
      return buildResponse({
        ...fresh,
        ok: false,
        errorCode: mapped.errorCode,
        error: mapped.error,
      });
    }

    return fresh;
  }

  async function setConversationAwareness(enabled) {
    const binary = resolveBinary();
    if (!binary) return buildMissingCliResponse();

    const snap = await readStatusSnapshot(binary);
    if (snap.notFound) return buildMissingCliResponse();
    if (snap.noDevice) {
      return buildResponse({
        ok: false,
        errorCode: 'NOT_CONNECTED',
        error: 'AirPods не подключены к macOS.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }
    if (snap.ambiguous) {
      return buildResponse({
        ok: false,
        errorCode: 'AMBIGUOUS_DEVICE',
        error: 'Подключено несколько устройств AirPods/Beats. Выберите нужное выводом звука macOS.',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    const devicePrefix = snap.disambiguate && snap.deviceName ? ['--device', snap.deviceName] : [];
    const targetState = enabled ? 'on' : 'off';
    const setRes = await invoke(binary, [
      ...devicePrefix,
      'conversation-awareness',
      'set',
      targetState,
      '--json',
    ]);

    if (setRes.notFound) return buildMissingCliResponse();
    if (setRes.timedOut) {
      return buildResponse({
        ok: false,
        errorCode: 'TIMEOUT',
        error: 'Превышено время ожидания при изменении «Распознавания разговора».',
        canReadStatus: true,
        platform: 'darwin',
      });
    }

    // Always re-read live state after any write attempt
    const fresh = await getStatus();

    if (setRes.exitCode !== 0 || setRes.parsed?.result !== 'ok') {
      const mapped = mapCliError(
        setRes.parsed,
        setRes.exitCode,
        'Не удалось переключить «Распознавание разговора».',
      );
      return buildResponse({
        ...fresh,
        ok: false,
        errorCode: mapped.errorCode,
        error: mapped.error,
      });
    }

    return fresh;
  }

  return {
    getStatus,
    setMode,
    setConversationAwareness,
  };
}
