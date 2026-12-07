// Draws the app icons (PNG) with no dependencies: a dark tile with a 3 × 3 cube face of coloured squares.
// Run it only when the icon design changes, then run scripts/build.mjs.
//
//   node scripts/icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/icons');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BG = hex('#EEF6F5'), TILE = hex('#1F2937');
const COLS = ['#FFD60A', '#16A34A', '#F7F7F2', '#D7263D', '#F7F7F2', '#FF8C1A', '#1E5BD8', '#FF8C1A', '#FFD60A'].map(hex);

function sdRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2 - r, hh = (y1 - y0) / 2 - r;
  const dx = Math.abs(x - cx) - hw, dy = Math.abs(y - cy) - hh;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

// The picture: list of [sdf, colour] painted in order. `s` scales the content toward the centre.
function scene(full, s) {
  const k = (v) => 0.5 + (v - 0.5) * s;
  const layers = [];
  if (full) layers.push([() => -1, BG]);
  layers.push([(x, y) => sdRoundRect(x, y, k(0.06), k(0.06), k(0.94), k(0.94), 0.2 * s), TILE]);
  const cell = 0.235, gap = 0.035, start = 0.5 - (3 * cell + 2 * gap) / 2;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const x0 = k(start + c * (cell + gap)), y0 = k(start + r * (cell + gap));
    layers.push([(x, y) => sdRoundRect(x, y, x0, y0, x0 + cell * s, y0 + cell * s, 0.045 * s), COLS[r * 3 + c]]);
  }
  return layers;
}

function render(size, layers, opaque) {
  const px = Buffer.alloc(size * size * 4);
  const N = 4; // 4 x 4 samples per pixel for smooth edges
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sj = 0; sj < N; sj++) for (let si = 0; si < N; si++) {
        const x = (i + (si + 0.5) / N) / size, y = (j + (sj + 0.5) / N) / size;
        let c = null;
        for (const [sd, col] of layers) if (sd(x, y) <= 0) c = col;
        if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
      }
      const n = N * N, o = (j * size + i) * 4;
      if (a) { px[o] = Math.round(r / (a / 255)); px[o + 1] = Math.round(g / (a / 255)); px[o + 2] = Math.round(b / (a / 255)); }
      px[o + 3] = opaque ? 255 : Math.round(a / n);
    }
  }
  return png(size, px);
}

// Minimal PNG encoder (RGBA, 8 bit).
function png(size, px) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xFFFFFFFF; for (const x of buf) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), render(192, scene(false, 1)));
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512, scene(false, 1)));
// Maskable: full-bleed background, content inside the central safe zone.
fs.writeFileSync(path.join(out, 'icon-maskable-512.png'), render(512, scene(true, 0.78), true));
// iPhone home screen: opaque, iOS rounds the corners itself.
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), render(180, scene(true, 0.9), true));
console.log('Icons written to docs/icons/');
