// Draws the installable app icons: node scripts/build-icons.js (no dependencies).
// The mark is the Dawn sun over the reference rail, on one dark field to every edge.
// Launchers cut icons into a circle, so the mark is scaled about the centre to stay inside it:
//   any      reach <= 46% of the width from the centre
//   maskable reach <= 40% (W3C maskable safe zone), so it has its own files
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FIELD = [10, 10, 11], MARK = [232, 89, 12]; // #0a0a0b, #e8590c
const ICONS = [
  { file: 'apple-touch-icon.png', size: 180, scale: 0.9 },
  { file: 'icon-192.png', size: 192, scale: 0.9 },
  { file: 'icon-512.png', size: 512, scale: 0.9 },
  { file: 'icon-192-maskable.png', size: 192, scale: 0.8 },
  { file: 'icon-512-maskable.png', size: 512, scale: 0.8 },
];

// Unscaled mark in unit coordinates.
const inMark = (x, y) =>
  (y < 0.514 && (x - 0.5) ** 2 + (y - 0.44) ** 2 <= 0.3 ** 2) ||
  (x >= 0.18 && x <= 0.82 && y >= 0.8 && y <= 0.8625);

const SUB = 8; // SUB x SUB samples per pixel, for smooth edges
function draw({ size, scale }) {
  const rgb = Buffer.alloc(size * size * 3);
  const unit = (p, s) => ((p + (s + 0.5) / SUB) / size - 0.5) / scale + 0.5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = 0;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) if (inMark(unit(x, i), unit(y, j))) n++;
    const a = n / (SUB * SUB);
    for (let c = 0; c < 3; c++) rgb[(y * size + x) * 3 + c] = Math.round(FIELD[c] + (MARK[c] - FIELD[c]) * a);
  }
  return rgb;
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
  return ~c >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
function png(size, rgb) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4);
  head[8] = 8; head[9] = 2; // 8-bit RGB, no alpha: nothing for a launcher to fill in
  const rows = Buffer.alloc(size * (size * 3 + 1)); // filter byte 0 per row
  for (let y = 0; y < size; y++) rgb.copy(rows, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { ICONS, draw };
if (require.main === module) for (const i of ICONS) {
  fs.writeFileSync(path.join(__dirname, '..', i.file), png(i.size, draw(i)));
  console.log('wrote ' + i.file);
}
