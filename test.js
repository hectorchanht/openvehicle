// OpenVehicle tests — `node test.js`. Fails (exit 1) if any seam breaks:
// registry shape, the canon check (incl. a deliberately changed canon), the page's
// pre-rendered card vs refs.json, STATUS truth, and — unless OFFLINE=1 — the live canon page.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('./vehicle.js');

let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.error('FAIL ' + name); } }

const reg = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs.json'), 'utf8'));
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// --- registry ------------------------------------------------------------------
ok(Array.isArray(reg.refs) && reg.refs.length >= 1, 'refs.json has at least one ref');
const ids = reg.refs.map(r => r.id);
ok(new Set(ids).size === ids.length, 'ref ids are unique');
reg.refs.forEach(r => ok(V.refProblems(r).length === 0, 'ref ' + r.id + ' valid: ' + V.refProblems(r).join('; ')));

// --- validator rejects bad refs (proves the gate bites) ---------------------------
const good = reg.refs[0];
const bad = (patch) => Object.assign(JSON.parse(JSON.stringify(good)), patch);
ok(V.refProblems(bad({ resolve: 'https://example.com/canon' })).length > 0, 'resolve-back off canon is rejected');
ok(V.refProblems(bad({ source: { url: 'https://evil.example/x', section: 'x' } })).length > 0, 'non-canon source is rejected');
ok(V.refProblems(bad({ label: 'official' })).length > 0, 'unknown truth label is rejected');
ok(V.refProblems(bad({ value: '' })).length > 0, 'empty value is rejected');
ok(V.refProblems(bad({ id: 'gate' })).length > 0, 'bare id is rejected');

// --- canon check ------------------------------------------------------------------
const fixture = (p) => '<main><h2>Other</h2><p>x</p>\n<h2>Gate + Ratchet</h2>\n    <p>' + p + '</p></main>';
ok(V.checkAgainstCanon(good, fixture(good.value)).state === 'match', 'same text → match');
ok(V.checkAgainstCanon(good, fixture(good.value.replace('鎖死', '鎖住'))).state === 'changed', 'edited canon → changed (never shown as verified)');
ok(V.checkAgainstCanon(good, '<h2>Something else</h2><p>x</p>').state === 'missing', 'section gone → missing');
ok(V.checkAgainstCanon(good, fixture('<strong>' + good.value + '</strong>')).state === 'match', 'markup inside the paragraph is ignored');
ok(V.citeUrl(good.id) === 'https://openvehicle.dawnstudio.app/?ref=' + good.id, 'citation URL shape');
ok(V.findRef(reg, 'dawn.canon.nope') === null, 'unknown id → null (page shows 未有收錄)');

// liveCheck never throws: network failure is a visible state
V.liveCheck(good, () => Promise.reject(new Error('down'))).then(r => {
  ok(r.state === 'unreachable', 'network failure → unreachable');
  return V.liveCheck(good, () => Promise.resolve({ ok: false, status: 500 }));
}).then(r => {
  ok(r.state === 'unreachable', 'HTTP error → unreachable');

  // --- page ----------------------------------------------------------------------
  const card = /<article class="card ref" data-ref-id="([^"]+)">([\s\S]*?)<\/article>/.exec(html);
  ok(!!card, 'page has the pre-rendered reference card');
  if (card) {
    const r = V.findRef(reg, card[1]);
    ok(!!r, 'pre-rendered card id exists in refs.json');
    const val = /data-ref="value">([\s\S]*?)<\/blockquote>/.exec(card[2]);
    ok(r && val && V.decode(val[1]) === V.decode(r.value), 'pre-rendered value == refs.json value (no drift)');
    ok(r && card[2].indexOf('href="' + r.resolve + '"') !== -1, 'pre-rendered resolve link == refs.json');
    ok(r && card[2].indexOf(V.citeUrl(r.id)) !== -1, 'pre-rendered citation URL present');
  }
  ok(/<script src="\/vehicle.js"><\/script>/.test(html), 'page loads vehicle.js');
  ok(!/first release in preparation/.test(html), 'STATUS no longer says "first release in preparation"');
  ok((html.match(/First reference live/g) || []).length >= 2, 'STATUS line updated in static HTML and EN I18N');
  ok(/第一條 reference 已上線/.test(html), 'STATUS updated in 繁中');
  ['refTitle', 'st_match', 'st_changed', 'st_unreachable', 'st_unknown', 'roadSteps'].forEach(k => {
    ok((html.match(new RegExp('\\b' + k + ':', 'g')) || []).length === 2, 'I18N key ' + k + ' in both en and zh');
  });
  ok(fs.existsSync(path.join(__dirname, 'docs', 'FOUNDING-BRIEF.md')), 'founding brief is in the repo');

  // --- live canon seam ---------------------------------------------------------------
  if (process.env.OFFLINE === '1') { console.log('(live canon check skipped: OFFLINE=1)'); return; }
  return Promise.all(reg.refs.map(r => V.liveCheck(r).then(res =>
    ok(res.state === 'match', 'LIVE ' + r.id + ' matches ' + r.source.url + ' → ' + res.state + (res.canon ? ' | canon now: ' + res.canon : ''))
  )));
}).then(() => {
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
});
