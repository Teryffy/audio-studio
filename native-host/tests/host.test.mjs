import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createAirPodsHandler } from '../src/dispatcher.mjs';
import { isValidExecutableCandidate } from '../src/execCli.mjs';
import { createFrameDecoder, encodeNativeMessage } from '../src/framing.mjs';
import { validateRequest } from '../src/protocol.mjs';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const HOST_PATH = resolve(THIS_DIR, '../src/host.mjs');
const TEMP_DIRS = [];

function createTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-airpods-test-'));
  TEMP_DIRS.push(dir);
  return dir;
}

after(() => {
  for (const dir of TEMP_DIRS) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * Creates a real executable fake `pods-control` binary backed by a JSON state file
 * and an invocation log file so we verify exact CLI arguments & post-write readback.
 */
function createFakePodsControl(initialState) {
  const dir = createTempDir();
  const statePath = join(dir, 'state.json');
  const logPath = join(dir, 'calls.log');
  const binPath = join(dir, 'pods-control');

  writeFileSync(statePath, JSON.stringify(initialState, null, 2), 'utf8');
  writeFileSync(logPath, '', 'utf8');

  const script = `#!/usr/bin/env node
const fs = require('node:fs');
const stateFile = ${JSON.stringify(statePath)};
const logFile = ${JSON.stringify(logPath)};
const args = process.argv.slice(2);
fs.appendFileSync(logFile, JSON.stringify(args) + '\\n', 'utf8');

const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));

if (state.delayMs) {
  setTimeout(() => process.exit(0), state.delayMs);
  return;
}

if (!state.connected) {
  if (args[0] === 'status') {
    process.stdout.write(JSON.stringify({ devices: [], error: 'no-device', result: 'error' }) + '\\n');
  } else {
    process.stdout.write(JSON.stringify({ device: null, error: 'no-device', result: 'error' }) + '\\n');
  }
  process.exit(1);
}

const cleanArgs = args.filter((a) => a !== '--json');
if (cleanArgs[0] === '--device') cleanArgs.splice(0, 2);

if (cleanArgs[0] === 'status') {
  const deviceRecord = {
    device: state.device,
    isSelectedAudioInput: false,
    isSelectedAudioOutput: true,
    listeningMode: state.mode,
  };
  if (state.caSupported !== false) {
    deviceRecord.conversationAwareness = state.ca;
  }
  process.stdout.write(JSON.stringify({ devices: [deviceRecord], result: 'ok' }) + '\\n');
  process.exit(0);
}

if (cleanArgs[0] === 'listening-mode' && cleanArgs[1] === 'list') {
  process.stdout.write(JSON.stringify({
    device: state.device,
    listeningMode: state.mode,
    result: 'ok',
    supportedListeningModes: state.supportedModes,
  }) + '\\n');
  process.exit(0);
}

if (cleanArgs[0] === 'listening-mode' && cleanArgs[1] === 'get') {
  process.stdout.write(JSON.stringify({
    device: state.device,
    listeningMode: state.mode,
    result: 'ok',
  }) + '\\n');
  process.exit(0);
}

if (cleanArgs[0] === 'listening-mode' && cleanArgs[1] === 'set') {
  const nextMode = cleanArgs[2];
  if (!state.supportedModes.includes(nextMode)) {
    process.stdout.write(JSON.stringify({
      device: state.device,
      error: 'unsupported',
      listeningMode: state.mode,
      result: 'error',
    }) + '\\n');
    process.exit(4);
  }
  state.mode = nextMode;
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
  process.stdout.write(JSON.stringify({
    device: state.device,
    listeningMode: state.mode,
    result: 'ok',
  }) + '\\n');
  process.exit(0);
}

if (cleanArgs[0] === 'conversation-awareness' && cleanArgs[1] === 'get') {
  if (state.caSupported === false) {
    process.stdout.write(JSON.stringify({ device: state.device, error: 'unsupported', result: 'error' }) + '\\n');
    process.exit(4);
  }
  process.stdout.write(JSON.stringify({
    conversationAwareness: state.ca,
    device: state.device,
    result: 'ok',
  }) + '\\n');
  process.exit(0);
}

if (cleanArgs[0] === 'conversation-awareness' && cleanArgs[1] === 'set') {
  if (state.caSupported === false) {
    process.stdout.write(JSON.stringify({ device: state.device, error: 'unsupported', result: 'error' }) + '\\n');
    process.exit(4);
  }
  state.ca = cleanArgs[2];
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
  process.stdout.write(JSON.stringify({
    conversationAwareness: state.ca,
    device: state.device,
    result: 'ok',
  }) + '\\n');
  process.exit(0);
}

process.stdout.write(JSON.stringify({ error: 'bad-args', result: 'error' }) + '\\n');
process.exit(2);
`;

  writeFileSync(binPath, script, 'utf8');
  chmodSync(binPath, 0o755);

  return {
    binPath,
    readCalls: () =>
      readFileSync(logPath, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
  };
}

/**
 * Creates a real executable fake `librepods-ctl.exe` binary matching the exact
 * one-way IPC behavior of `raab-ing/librepods-windows`.
 */
function createFakeLibrePodsCtl({ running = true } = {}) {
  const dir = createTempDir();
  const logPath = join(dir, 'win-calls.log');
  const binPath = join(dir, 'librepods-ctl.exe');

  writeFileSync(logPath, '', 'utf8');

  const script = `#!/usr/bin/env node
const fs = require('node:fs');
const logFile = ${JSON.stringify(logPath)};
const args = process.argv.slice(2);
fs.appendFileSync(logFile, JSON.stringify(args) + '\\n', 'utf8');

if (!${JSON.stringify(running)}) {
  process.stderr.write('Could not connect to librepods (is it running?)\\n');
  process.exit(1);
}
process.exit(0);
`;

  writeFileSync(binPath, script, 'utf8');
  chmodSync(binPath, 0o755);

  return {
    binPath,
    readCalls: () =>
      readFileSync(logPath, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
  };
}

/**
 * Spawns the real `native-host/src/host.mjs` process, sends framed Native Messaging
 * requests over stdin, and decodes 4-byte framed responses from stdout.
 */
function runHostProcess(messages, envOverrides = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [HOST_PATH], {
      env: { ...process.env, ...envOverrides },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses = [];
    let stderrText = '';
    let frameError = null;

    const decode = createFrameDecoder(
      (msg) => responses.push(msg),
      (err) => {
        frameError = err;
      },
    );

    child.stdout.on('data', (chunk) => decode(chunk));
    child.stderr.on('data', (chunk) => {
      stderrText += chunk.toString('utf8');
    });
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (frameError) {
        rejectPromise(frameError);
        return;
      }
      resolvePromise({ code, responses, stderr: stderrText });
    });

    for (const msg of messages) {
      child.stdin.write(encodeNativeMessage(msg));
    }
    child.stdin.end();
  });
}

describe('Native Messaging framing', () => {
  it('encodes and decodes fragmented and batched 4-byte UInt32LE JSON frames', () => {
    const received = [];
    const errors = [];
    const push = createFrameDecoder(
      (msg) => received.push(msg),
      (err) => errors.push(err),
    );

    const frame1 = encodeNativeMessage({ action: 'getStatus', note: 'Привет AirPods 🎧' });
    const frame2 = encodeNativeMessage({ action: 'setMode', mode: 'anc' });
    const combined = Buffer.concat([frame1, frame2]);

    // Feed 3 bytes at a time to test partial headers and payloads
    for (let i = 0; i < combined.length; i += 3) {
      push(combined.subarray(i, Math.min(combined.length, i + 3)));
    }

    assert.equal(errors.length, 0);
    assert.deepEqual(received, [
      { action: 'getStatus', note: 'Привет AirPods 🎧' },
      { action: 'setMode', mode: 'anc' },
    ]);
  });

  it('rejects oversized or zero-length frames cleanly', () => {
    const errors = [];
    const push = createFrameDecoder(
      () => assert.fail('Should not emit message'),
      (err) => errors.push(err),
    );

    const bad = Buffer.alloc(4);
    bad.writeUInt32LE(0, 0);
    push(bad);
    assert.equal(errors.length, 1);
  });
});

describe('Protocol and CLI security allowlist', () => {
  it('rejects shell metacharacters and invalid actions', () => {
    assert.equal(validateRequest({ action: 'setMode', mode: 'anc; rm -rf /' }).valid, false);
    assert.equal(validateRequest({ action: 'setMode', mode: 'noise-cancellation' }).valid, false);
    assert.equal(validateRequest({ action: 'exec', cmd: 'ls' }).valid, false);
    assert.equal(
      validateRequest({ action: 'setConversationAwareness', enabled: 'on' }).valid,
      false,
    );
    assert.equal(validateRequest({ action: 'setMode', mode: 'anc' }).valid, true);
    assert.equal(
      validateRequest({ action: 'setConversationAwareness', enabled: true }).valid,
      true,
    );
  });

  it('rejects relative paths and non-allowlisted binary basenames', () => {
    assert.equal(isValidExecutableCandidate('pods-control', ['pods-control'], 'darwin'), false);
    assert.equal(isValidExecutableCandidate('/bin/sh', ['pods-control'], 'darwin'), false);
  });
});

describe('macOS native host end-to-end with fake pods-control CLI', () => {
  it('reads status, switches mode to anc (noise-cancellation), toggles CA, and re-reads state after each change', async () => {
    const fake = createFakePodsControl({
      connected: true,
      device: 'AirPods Pro 3',
      mode: 'transparency',
      ca: 'off',
      supportedModes: ['off', 'transparency', 'adaptive', 'noise-cancellation'],
      caSupported: true,
    });

    const { code, responses } = await runHostProcess(
      [
        { action: 'getStatus' },
        { action: 'setMode', mode: 'anc' },
        { action: 'setConversationAwareness', enabled: true },
      ],
      {
        PULSE_AIRPODS_PLATFORM: 'darwin',
        PULSE_AIRPODS_CLI_PATH: fake.binPath,
      },
    );

    assert.equal(code, 0);
    assert.equal(responses.length, 3);

    // 1. Initial getStatus
    assert.equal(responses[0].ok, true);
    assert.equal(responses[0].mode, 'transparency');
    assert.equal(responses[0].conversationAwareness, false);
    assert.equal(responses[0].conversationAwarenessSupported, true);
    assert.equal(responses[0].canReadStatus, true);
    assert.equal(responses[0].deviceName, 'AirPods Pro 3');
    assert.deepEqual(responses[0].supportedModes, ['off', 'transparency', 'adaptive', 'anc']);

    // 2. After setMode('anc') -> mapped to noise-cancellation & re-read
    assert.equal(responses[1].ok, true);
    assert.equal(responses[1].mode, 'anc');
    assert.equal(responses[1].conversationAwareness, false);

    // 3. After setConversationAwareness(true) -> mapped to on & re-read
    assert.equal(responses[2].ok, true);
    assert.equal(responses[2].mode, 'anc');
    assert.equal(responses[2].conversationAwareness, true);

    const calls = fake.readCalls();
    const setModeIdx = calls.findIndex(
      (c) => c.join(' ') === 'listening-mode set noise-cancellation --json',
    );
    const setCaIdx = calls.findIndex((c) => c.join(' ') === 'conversation-awareness set on --json');
    assert.ok(setModeIdx >= 0, 'Expected listening-mode set noise-cancellation --json');
    assert.ok(setCaIdx > setModeIdx, 'Expected conversation-awareness set on --json');
    // Verify state was re-read AFTER the last write
    const callsAfterLastWrite = calls.slice(setCaIdx + 1);
    assert.ok(
      callsAfterLastWrite.some((c) => c[0] === 'listening-mode' && c[1] === 'list'),
      'Expected post-write status re-read',
    );
  });

  it('reports NOT_CONNECTED when AirPods are disconnected', async () => {
    const fake = createFakePodsControl({ connected: false });

    const { code, responses } = await runHostProcess([{ action: 'getStatus' }], {
      PULSE_AIRPODS_PLATFORM: 'darwin',
      PULSE_AIRPODS_CLI_PATH: fake.binPath,
    });

    assert.equal(code, 0);
    assert.equal(responses[0].ok, false);
    assert.equal(responses[0].errorCode, 'NOT_CONNECTED');
    assert.equal(responses[0].mode, null);
    assert.deepEqual(responses[0].supportedModes, []);
  });

  it('exposes only supported modes and returns UNSUPPORTED if off is disallowed', async () => {
    const fake = createFakePodsControl({
      connected: true,
      device: 'AirPods Pro 3',
      mode: 'adaptive',
      ca: 'on',
      supportedModes: ['transparency', 'adaptive', 'noise-cancellation'],
      caSupported: false,
    });

    const { responses } = await runHostProcess(
      [{ action: 'getStatus' }, { action: 'setMode', mode: 'off' }],
      {
        PULSE_AIRPODS_PLATFORM: 'darwin',
        PULSE_AIRPODS_CLI_PATH: fake.binPath,
      },
    );

    assert.equal(responses[0].ok, true);
    assert.deepEqual(responses[0].supportedModes, ['transparency', 'adaptive', 'anc']);
    assert.equal(responses[0].conversationAwarenessSupported, false);
    assert.equal(responses[0].conversationAwareness, null);

    assert.equal(responses[1].ok, false);
    assert.equal(responses[1].errorCode, 'UNSUPPORTED');
    assert.equal(responses[1].mode, 'adaptive');
  });

  it('reports NO_CLI when pods-control binary is missing', async () => {
    const handle = createAirPodsHandler({
      platform: 'darwin',
      resolveBinary: () => null,
    });
    const res = await handle({ action: 'getStatus' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'NO_CLI');
    assert.equal(res.mode, null);
    assert.deepEqual(res.supportedModes, []);
  });

  it('enforces CLI execution timeout cleanly', async () => {
    const fake = createFakePodsControl({ connected: true, delayMs: 500 });
    const handle = createAirPodsHandler({
      platform: 'darwin',
      cliPath: fake.binPath,
      timeoutMs: 80,
    });
    const res = await handle({ action: 'getStatus' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'TIMEOUT');
  });
});

describe('Windows native host end-to-end with fake librepods-ctl.exe CLI', () => {
  it('sends noise:anc without fabricating status and rejects Conversation Awareness as unsupported', async () => {
    const fake = createFakeLibrePodsCtl({ running: true });

    const { code, responses } = await runHostProcess(
      [
        { action: 'getStatus' },
        { action: 'setMode', mode: 'anc' },
        { action: 'setMode', mode: 'adaptive' },
        { action: 'setConversationAwareness', enabled: true },
      ],
      {
        PULSE_AIRPODS_PLATFORM: 'win32',
        PULSE_AIRPODS_CLI_PATH: fake.binPath,
      },
    );

    assert.equal(code, 0);
    assert.equal(responses.length, 4);

    // 1. getStatus does NOT fabricate mode or CA state
    assert.equal(responses[0].ok, true);
    assert.equal(responses[0].mode, null);
    assert.equal(responses[0].conversationAwareness, null);
    assert.equal(responses[0].canReadStatus, false);
    assert.equal(responses[0].conversationAwarenessSupported, false);
    assert.deepEqual(responses[0].supportedModes, ['off', 'transparency', 'adaptive', 'anc']);

    // 2 & 3. setMode executes noise:anc and noise:adaptive
    assert.equal(responses[1].ok, true);
    assert.equal(responses[1].mode, null);
    assert.equal(responses[2].ok, true);
    assert.equal(responses[2].mode, null);

    // 4. setConversationAwareness is disabled / unsupported
    assert.equal(responses[3].ok, false);
    assert.equal(responses[3].errorCode, 'UNSUPPORTED');
    assert.equal(responses[3].conversationAwarenessSupported, false);

    assert.deepEqual(fake.readCalls(), [['noise:anc'], ['noise:adaptive']]);
  });

  it('reports APP_NOT_RUNNING when LibrePods desktop app is closed on Windows', async () => {
    const fake = createFakeLibrePodsCtl({ running: false });

    const { responses } = await runHostProcess([{ action: 'setMode', mode: 'transparency' }], {
      PULSE_AIRPODS_PLATFORM: 'win32',
      PULSE_AIRPODS_CLI_PATH: fake.binPath,
    });

    assert.equal(responses[0].ok, false);
    assert.equal(responses[0].errorCode, 'APP_NOT_RUNNING');
    assert.deepEqual(fake.readCalls(), [['noise:transparency']]);
  });

  it('reports NO_CLI when librepods-ctl.exe is missing on Windows', async () => {
    const handle = createAirPodsHandler({
      platform: 'win32',
      resolveBinary: () => null,
    });
    const res = await handle({ action: 'getStatus' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'NO_CLI');
    assert.deepEqual(res.supportedModes, []);
  });
});
