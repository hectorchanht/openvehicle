// App icons (canon conv-686 / conv-687): one field colour to every edge, and a circle crop never
// touches the mark. Measured on the pixels of the committed files, not on the generator's numbers.
// Run through test.js (`node test.js`), or alone: `node test-icons.js`.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { ICONS, draw } = require('./scripts/build-icons.js');

// 8-bit RGB, non-interlaced PNG -> { w, h, rgb }; anything else throws (alpha is a finding here).
function decode(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (buf[24] !== 8 || buf[25] !== 2 || buf[28] !== 0) throw new Error('not an opaque 8-bit RGB PNG');
  const idat = [];
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o);
    if (buf.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + len));
    o += len + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = w * 3, rgb = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) {
    const a = x >= 3 ? rgb[y * row + x - 3] : 0, b = y ? rgb[(y - 1) * row + x] : 0, c = x >= 3 && y ? rgb[(y - 1) * row + x - 3] : 0;
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    rgb[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][raw[y * (row + 1)]];
  }
  return { w, h, rgb };
}

// How far the mark reaches from the centre (share of the width), and whether the edge is all field.
function measure({ w, h, rgb }) {
  const off = (x, y) => Math.max(...[0, 1, 2].map(c => Math.abs(rgb[(y * w + x) * 3 + c] - rgb[c])));
  let reach = 0, edge = true;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (off(x, y) > 24) {
    reach = Math.max(reach, Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5));
    if (!x || !y || x === w - 1 || y === h - 1) edge = false;
  }
  return { reach, edge };
}

module.exports = function iconTests(ok) {
  const read = f => fs.readFileSync(path.join(__dirname, f));
  const man = JSON.parse(read('site.webmanifest'));
  const routes = JSON.parse(read('_routes.json')).exclude;
  const listed = man.icons.map(i => ({ file: i.src.slice(1), size: parseInt(i.sizes, 10), maskable: /maskable/.test(i.purpose || '') }));
  const plain = listed.filter(i => !i.maskable).map(i => i.file);
  const own = listed.filter(i => i.maskable);
  ok(own.length > 0 && own.every(i => !plain.includes(i.file)), 'manifest has maskable icons in files of their own');

  for (const i of listed.concat({ file: 'apple-touch-icon.png', size: 180, maskable: false })) {
    const limit = i.maskable ? 0.4 : 0.46;
    let img = null, err = 'missing';
    try { img = decode(read(i.file)); } catch (e) { err = e.message; }
    ok(img, i.file + ' is an opaque PNG' + (img ? '' : ': ' + err));
    if (!img) continue;
    const m = measure(img), src = ICONS.find(s => s.file === i.file);
    ok(img.w === i.size && img.h === i.size, i.file + ' is ' + i.size + 'px as declared');
    ok(m.edge, i.file + ' has one field colour along every edge');
    ok(m.reach > 0.25 && m.reach <= limit, i.file + ' mark survives a circle crop: reaches ' + (m.reach * 100).toFixed(1) + '%, limit ' + limit * 100 + '%');
    ok(src && draw(src).equals(img.rgb), i.file + ' == scripts/build-icons.js (run node scripts/build-icons.js)');
    ok(routes.includes('/' + i.file), i.file + ' is published (_routes.json)');
  }
};

if (require.main === module) {
  let bad = 0;
  module.exports((c, name) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + name); });
  process.exit(bad ? 1 : 0);
}
