// OpenVehicle tests — `node test.js`. Fails (exit 1) if any seam breaks:
// registry shape, the canon check (incl. a deliberately changed canon), the generator +
// correction history against fixture canons that change, the page's generated card and list
// vs refs.json, STATUS truth, and — unless OFFLINE=1 — the live canon page (every section
// covered, every value matching, the generator up to date).
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('./vehicle.js');
const B = require('./build-refs.js');

let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.error('FAIL ' + name); } }

const reg = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs.json'), 'utf8'));
const meta = JSON.parse(fs.readFileSync(path.join(__dirname, 'sections.json'), 'utf8'));
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// --- registry ------------------------------------------------------------------
ok(Array.isArray(reg.refs) && reg.refs.length >= 12, 'refs.json has a ref for every canon section (>= 12)');
const active = reg.refs.filter(r => !r.withdrawn);
ok(active.every(r => meta.sections[r.source.section] && meta.sections[r.source.section].id === r.id), 'every active ref id comes from sections.json for its canon heading');
ok(reg.refs.every(r => r.title.zh === r.source.section), 'zh title is the canon heading itself (not hand-copied)');
ok(!!V.findRef(reg, B.DEFAULT_REF), 'default card ref exists');
const ids = reg.refs.map(r => r.id);
ok(new Set(ids).size === ids.length, 'ref ids are unique');
reg.refs.forEach(r => ok(V.refProblems(r).length === 0, 'ref ' + r.id + ' valid: ' + V.refProblems(r).join('; ')));

// --- validator rejects bad refs (proves the gate bites) ---------------------------
const good = V.findRef(reg, B.DEFAULT_REF);
const bad = (patch) => Object.assign(JSON.parse(JSON.stringify(good)), patch);
ok(V.refProblems(bad({ resolve: 'https://example.com/canon' })).length > 0, 'resolve-back off canon is rejected');
ok(V.refProblems(bad({ source: { url: 'https://evil.example/x', section: 'x' } })).length > 0, 'non-canon source is rejected');
ok(V.refProblems(bad({ label: 'official' })).length > 0, 'unknown truth label is rejected');
ok(V.refProblems(bad({ value: '' })).length > 0, 'empty value is rejected');
ok(V.refProblems(bad({ id: 'gate' })).length > 0, 'bare id is rejected');
ok(V.refProblems(bad({ gloss: { en: 'x', of: '00000000' } })).length > 0, 'gloss of a different text is rejected');
ok(V.refProblems(bad({ corrections: [{ date: '2026-12-06', old: 'x' }] })).length > 0, 'correction without kind/note is rejected');
ok(V.refProblems(bad({ withdrawn: 'yesterday' })).length > 0, 'bad withdrawn date is rejected');

// --- canon check ------------------------------------------------------------------
const fixture = (p) => '<main><h2>Other</h2><p>x</p>\n<h2>Gate + Ratchet</h2>\n    <p>' + p + '</p></main>';
ok(V.checkAgainstCanon(good, fixture(good.value)).state === 'match', 'same text → match');
ok(V.checkAgainstCanon(good, fixture(good.value.replace('鎖死', '鎖住'))).state === 'changed', 'edited canon → changed (never shown as verified)');
ok(V.checkAgainstCanon(good, '<h2>Something else</h2><p>x</p>').state === 'missing', 'section gone → missing');
ok(V.checkAgainstCanon(good, fixture('<strong>' + good.value + '</strong>')).state === 'match', 'markup inside the paragraph is ignored');
ok(V.citeUrl(good.id) === 'https://openvehicle.dawnstudio.app/?ref=' + good.id, 'citation URL shape');
ok(V.findRef(reg, 'dawn.canon.nope') === null, 'unknown id → null (page shows 未有收錄)');
const crystals = '<h2>今夜結晶</h2>\n<div class="crystals">\n<p><strong>甲</strong> — 一。</p>\n<p><strong>乙</strong> — 二。</p>\n</div>\n<p>footer</p>';
ok(V.canonSection(crystals, '今夜結晶') === '甲 — 一。\n乙 — 二。', 'a <div> of paragraphs is one section, paragraphs kept apart');
ok(V.canonSections(fixture('x') + crystals).map(s => s.section).join('|') === 'Other|Gate + Ratchet|今夜結晶', 'canonSections finds every <h2> section in order');

// --- generator + correction history, against fixture canons that change ------------------
(function () {
  const page = (secs) => '<html><body><nav>Home</nav><main><h1>天光 Canon</h1>' +
    secs.map(s => '<h2>' + s[0] + '</h2>\n<p>' + s[1] + '</p>').join('\n') + '<p>footer</p></main></body></html>';
  const GR = 'Gate + Ratchet';
  const m = { sections: {
    '前提': { id: 'dawn.canon.premise', en: 'The premise', gloss: { en: 'premise gloss', of: V.fingerprint('前提一。') } },
    [GR]: { id: 'dawn.canon.gate-ratchet', en: GR, gloss: { en: 'gr gloss', of: V.fingerprint('閘一。') } },
    '終點': { id: 'dawn.canon.destination', en: 'The destination' } } };
  const v1 = page([['前提', '前提一。'], [GR, '閘一。'], ['終點', '終一。']]);
  const r1 = B.build({ canonHtml: v1, registry: { refs: [] }, meta: m, html, date: '2026-12-01' });
  ok(r1.errors.length === 0, 'fixture v1 builds: ' + r1.errors.join('; '));
  ok(r1.registry.refs.length === 3 && r1.registry.refs.every(r => r.corrections.length === 0 && r.taken === '2026-12-01'), 'v1: one ref per section, no corrections');
  ok(V.findRef(r1.registry, 'dawn.canon.gate-ratchet').value === '閘一。', 'v1: value read from the canon page');
  ok(V.findRef(r1.registry, 'dawn.canon.premise').gloss.en === 'premise gloss', 'v1: gloss served while its fingerprint matches');

  // canon changes one text
  const v2 = page([['前提', '前提一。'], [GR, '閘<strong>二</strong>。'], ['終點', '終一。']]);
  const r2 = B.build({ canonHtml: v2, registry: r1.registry, meta: m, html: r1.html, date: '2026-12-05' });
  const g2 = V.findRef(r2.registry, 'dawn.canon.gate-ratchet');
  ok(r2.errors.length === 0 && r2.changes.join() === 'changed dawn.canon.gate-ratchet', 'v2: exactly the changed section is reported');
  ok(g2.value === '閘二。' && g2.taken === '2026-12-05', 'v2: ref serves the new canon text, taken = date of change');
  ok(g2.corrections.length === 1 && g2.corrections[0].date === '2026-12-05' && g2.corrections[0].old === '閘一。' && g2.corrections[0].kind === 'changed' && !!g2.corrections[0].note,
    'v2: correction records {date, kind, old, note}');
  ok(!g2.gloss, 'v2: stale gloss (translation of the old text) is no longer served');
  ok(V.findRef(r2.registry, 'dawn.canon.premise').corrections.length === 0, 'v2: unchanged sections get no correction');
  ok(r2.registry.updated === '2026-12-05', 'v2: registry updated date moves');
  const card2 = /<article class="card ref"[\s\S]*?<\/article>/.exec(r2.html)[0];
  ok(/data-ref="value">閘二。</.test(card2), 'v2: page card shows the new text');
  ok(/<ol class="corr"><li data-kind="changed"><time>2026-12-05<\/time>[\s\S]*<del lang="zh-Hant">閘一。<\/del>/.test(card2), 'v2: page card shows the correction with the earlier text');
  ok(/data-ref-link="dawn.canon.gate-ratchet"[\s\S]*?1 correction<\/span><\/li>/.test(r2.html), 'v2: reference list flags the corrected ref');
  ok(V.refProblems(g2).length === 0, 'v2: corrected ref is still valid');

  // same canon again: idempotent
  const r2b = B.build({ canonHtml: v2, registry: r2.registry, meta: m, html: r2.html, date: '2026-12-06' });
  ok(r2b.changes.length === 0 && JSON.stringify(r2b.registry) === JSON.stringify(r2.registry) && r2b.html === r2.html, 'rebuild on unchanged canon changes nothing (idempotent)');

  // a section leaves canon, then returns
  const v3 = page([['前提', '前提一。'], [GR, '閘二。']]);
  const r3 = B.build({ canonHtml: v3, registry: r2.registry, meta: m, html: r2.html, date: '2026-12-07' });
  const d3 = V.findRef(r3.registry, 'dawn.canon.destination');
  ok(d3 && d3.withdrawn === '2026-12-07' && d3.value === '終一。' && d3.corrections[0].kind === 'withdrawn', 'v3: removed section kept as withdrawn (citation still resolves)');
  ok(/class="is-withdrawn"/.test(r3.html), 'v3: list marks the withdrawn ref');
  const r4 = B.build({ canonHtml: v1, registry: r3.registry, meta: m, html: r3.html, date: '2026-12-08' });
  const d4 = V.findRef(r4.registry, 'dawn.canon.destination');
  ok(!d4.withdrawn && d4.corrections.length === 2 && d4.corrections[1].kind === 'restored', 'v4: section back → restored, history kept');

  // a new section nobody named yet: fail loudly, never guess an id
  const v5 = page([['前提', '前提一。'], [GR, '閘二。'], ['終點', '終一。'], ['新節', '新。']]);
  const r5 = B.build({ canonHtml: v5, registry: r4.registry, meta: m, html: r4.html, date: '2026-12-09' });
  ok(r5.errors.some(e => /新節/.test(e)), 'v5: unnamed new canon section fails the build');
  ok(B.build({ canonHtml: '<html><body>maintenance</body></html>', registry: r4.registry, meta: m, html, date: '2026-12-09' }).errors.length > 0,
    'a canon page with no sections fails the build (never withdraws everything)');
  const v6 = page([['終點', '終一。']]).replace('<h1>天光 Canon</h1>', '<h1>天光 Canon</h1><p>我哋嘅終點</p>');
  ok(B.build({ canonHtml: v6, registry: { refs: [] }, meta: m, html, date: '2026-12-09' }).errors.some(e => /終點/.test(e)), 'heading text earlier on the page fails (resolve link would land wrong)');
})();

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
  const between = (which) => { const [b, e] = B.MARK[which]; const i = html.indexOf(b), j = html.indexOf(e); return i === -1 || j === -1 ? null : html.slice(i + b.length, j).trim(); };
  ok(between('card') === B.renderCard(V.findRef(reg, B.DEFAULT_REF)), 'generated card == refs.json (run node build-refs.js)');
  ok(between('list') === B.renderList(reg.refs), 'generated reference list == refs.json (run node build-refs.js)');
  ok(reg.refs.every(r => html.indexOf('href="/?ref=' + r.id + '"') !== -1), 'every ref is listed on the page with its ?ref= URL');
  ok(/<script src="\/vehicle.js"><\/script>/.test(html), 'page loads vehicle.js');
  ok(!/first release in preparation/.test(html), 'STATUS no longer says "first release in preparation"');
  const counts = (html.match(/(\d+) references live/g) || []).map(x => parseInt(x, 10));
  ok(counts.length >= 3 && counts.every(n => n === active.length), 'STATUS count == active refs in refs.json (static, en, zh): ' + counts.join(','));
  ok(!/correction history and the API for AIs are not built yet/i.test(html) && !/Claim check、更正歷史同 AI 用嘅 API 未做/.test(html), 'STATUS no longer claims correction history is unbuilt');
  ok((html.match(/<strong>Done<\/strong> — every canon section/g) || []).length === 2 && /<strong>已完成<\/strong> — canon 每一節/.test(html), 'ROADMAP marks step 2 done (static, en, zh)');
  ok((html.match(/<strong>Next<\/strong> — claim check/g) || []).length === 2, 'ROADMAP names claim check as next');
  ['refTitle', 'st_match', 'st_changed', 'st_unreachable', 'st_unknown', 'roadSteps', 'listTitle', 'listIntro',
   'corr_changed', 'corr_withdrawn', 'corr_restored', 'corr_pending', 'corr_earlier'].forEach(k => {
    ok((html.match(new RegExp('\\b' + k + ':', 'g')) || []).length === 2, 'I18N key ' + k + ' in both en and zh');
  });
  ok(fs.existsSync(path.join(__dirname, 'docs', 'FOUNDING-BRIEF.md')), 'founding brief is in the repo');

  // --- live canon seam ---------------------------------------------------------------
  if (process.env.OFFLINE === '1') { console.log('(live canon check skipped: OFFLINE=1)'); return; }
  return fetch(V.CANON_URL, { cache: 'no-store' }).then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); }).then(canon => {
    const once = () => Promise.resolve({ ok: true, text: () => Promise.resolve(canon) });
    const live = V.canonSections(canon);
    ok(live.length >= 12, 'LIVE canon page has its sections (' + live.length + ')');
    live.forEach(s => { const r = reg.refs.find(x => x.source.section === s.section && !x.withdrawn);
      ok(!!r, 'LIVE canon section "' + s.section + '" has a ref (run node build-refs.js)'); });
    const b = B.build({ canonHtml: canon, registry: reg, meta, html, date: new Date().toISOString().slice(0, 10) });
    ok(b.errors.length === 0 && b.changes.length === 0, 'LIVE generator up to date: ' + b.errors.concat(b.changes).join('; '));
    return Promise.all(active.map(r => V.liveCheck(r, once).then(res =>
      ok(res.state === 'match', 'LIVE ' + r.id + ' matches ' + r.source.url + ' → ' + res.state + (res.canon ? ' | canon now: ' + res.canon : ''))
    )));
  }).catch(e => ok(false, 'LIVE canon reachable: ' + e.message));
}).then(() => {
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
});
