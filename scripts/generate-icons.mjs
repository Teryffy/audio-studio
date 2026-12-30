/**
 * Generates Audio Studio PNG icons (16, 32, 48, 128) using a zero-dependency
 * SDF squircle + studio equalizer bar rasterizer.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZES = [16, 32, 48, 128];
const SUPERSAMPLE = 4;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/icons');

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundBox(x, y, hx, hy, radius) {
  const qx = Math.abs(x) - hx + radius;
  const qy = Math.abs(y) - hy + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

const lerp = (a, b, t) => a + (b - a) * t;

const BARS = [
  { x: -0.44, h: 0.24 },
  { x: -0.22, h: 0.46 },
  { x: 0.0, h: 0.34 },
  { x: 0.22, h: 0.54 },
  { x: 0.44, h: 0.28 },
];

function shade(u, v) {
  const box = sdRoundBox(u, v, 0.92, 0.92, 0.42);
  if (box > 0) return null;
  const t = (u + v + 2) / 4;
  // Deep ocean sapphire → violet studio glass gradient
  let r = lerp(18, 96, t);
  let g = lerp(136, 72, t);
  let b = lerp(248, 232, t);

  const sheen = Math.max(0, 1 - Math.hypot(u * 0.85, v + 0.92) / 1.25) * 0.36;
  r = lerp(r, 255, sheen);
  g = lerp(g, 255, sheen);
  b = lerp(b, 255, sheen);

  const rim = box > -0.055 ? 0.26 : 0;
  r = lerp(r, 255, rim);
  g = lerp(g, 255, rim);
  b = lerp(b, 255, rim);

  for (const bar of BARS) {
    if (sdRoundBox(u - bar.x, v, 0.068, bar.h, 0.068) <= 0) {
      return [255, 255, 255];
    }
  }
  return [r, g, b];
}

function render(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const n = size * SUPERSAMPLE;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const u = ((x * SUPERSAMPLE + sx + 0.5) / n) * 2 - 1;
          const v = ((y * SUPERSAMPLE + sy + 0.5) / n) * 2 - 1;
          const c = shade(u, v);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          a += 1;
        }
      }
      const i = (y * size + x) * 4;
      const samples = SUPERSAMPLE * SUPERSAMPLE;
      rgba[i] = a ? Math.round(r / a) : 0;
      rgba[i + 1] = a ? Math.round(g / a) : 0;
      rgba[i + 2] = a ? Math.round(b / a) : 0;
      rgba[i + 3] = Math.round((a / samples) * 255);
    }
  }
  return rgba;
}

mkdirSync(outDir, { recursive: true });
for (const size of SIZES) {
  const file = resolve(outDir, `icon-${size}.png`);
  writeFileSync(file, encodePng(size, render(size)));
  console.log(`✓ ${file}`);
}
