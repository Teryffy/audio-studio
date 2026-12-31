/**
 * Native Messaging stdio framing (4-byte UInt32LE length prefix + UTF-8 JSON).
 * Only valid framed JSON messages are ever written to stdout; diagnostics go to stderr.
 */

const MAX_INCOMING_BYTES = 64 * 1024;
const MAX_OUTGOING_BYTES = 1024 * 1024;

export function encodeNativeMessage(payload) {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  if (json.length > MAX_OUTGOING_BYTES) {
    throw new Error(`Outgoing native message exceeds ${MAX_OUTGOING_BYTES} bytes`);
  }
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32LE(json.length, 0);
  return Buffer.concat([header, json]);
}

export function writeNativeMessage(stream, payload) {
  const frame = encodeNativeMessage(payload);
  stream.write(frame);
}

/**
 * Stateful incremental decoder for Chrome/Brave Native Messaging frames.
 */
export function createFrameDecoder(onMessage, onError) {
  let buffer = Buffer.alloc(0);

  return function push(chunk) {
    buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk]);

    while (buffer.length >= 4) {
      const length = buffer.readUInt32LE(0);
      if (length === 0 || length > MAX_INCOMING_BYTES) {
        buffer = Buffer.alloc(0);
        onError(new Error(`Invalid native message length: ${length}`));
        return;
      }
      if (buffer.length < 4 + length) {
        return;
      }

      const raw = buffer.subarray(4, 4 + length).toString('utf8');
      buffer = buffer.subarray(4 + length);

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        onError(
          new Error(`Malformed JSON payload: ${err instanceof Error ? err.message : String(err)}`),
        );
        continue;
      }
      onMessage(parsed);
    }
  };
}
