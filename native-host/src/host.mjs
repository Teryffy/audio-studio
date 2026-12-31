#!/usr/bin/env node
import { createAirPodsHandler } from './dispatcher.mjs';
import { createFrameDecoder, writeNativeMessage } from './framing.mjs';
import { buildResponse } from './protocol.mjs';

function logErr(message) {
  process.stderr.write(`[com.audiostudio.airpods] ${message}\n`);
}

const envPlatform = process.env.PULSE_AIRPODS_PLATFORM;
const resolvedPlatform =
  envPlatform === 'darwin' || envPlatform === 'win32' ? envPlatform : process.platform;

const handleRequest = createAirPodsHandler({
  platform: resolvedPlatform,
});

// Serialize requests sequentially so stdout frames never interleave
let queue = Promise.resolve();

const pushChunk = createFrameDecoder(
  (message) => {
    queue = queue
      .then(async () => {
        const response = await handleRequest(message);
        writeNativeMessage(process.stdout, response);
      })
      .catch((err) => {
        logErr(`Unhandled error: ${err instanceof Error ? err.stack || err.message : String(err)}`);
        writeNativeMessage(
          process.stdout,
          buildResponse({
            ok: false,
            errorCode: 'CLI_ERROR',
            error: 'Внутренняя ошибка native-хоста AirPods.',
          }),
        );
      });
  },
  (err) => {
    logErr(`Frame error: ${err.message}`);
    writeNativeMessage(
      process.stdout,
      buildResponse({
        ok: false,
        errorCode: 'BAD_REQUEST',
        error: 'Некорректный формат сообщения Native Messaging.',
      }),
    );
  },
);

process.stdin.on('data', (chunk) => {
  pushChunk(chunk);
});

process.stdin.on('end', () => {
  void queue.finally(() => {
    process.exit(0);
  });
});

process.on('uncaughtException', (err) => {
  logErr(`Fatal exception: ${err instanceof Error ? err.stack || err.message : String(err)}`);
  process.exit(1);
});
