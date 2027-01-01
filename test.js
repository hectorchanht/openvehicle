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

// --- first screen (design-lint T15, conv-453): the hero leads with a TL;DR, never a paragraph wall ---
{
  const hero = (html.match(/<div class="hero">([\s\S]*?)<\/div>\s*<section/) || [])[1] || '';
  ok(/<ul class="tldr" data-tldr\b/.test(hero), 'hero carries the TL;DR summary (ul.tldr[data-tldr]) above the fold');
  ok(!/<p class="measure"/.test(hero), 'the long "measure" paragraph stays out of the hero (below the TL;DR)');
  const heroProse = hero.replace(/<ul class="tldr"[\s\S]*?<\/ul>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  ok(heroProse.length < 200, 'hero prose outside the TL;DR stays short (< 200 chars, was ' + heroProse.length + ')');
  for (const k of ['tldrLabel', 'tldr1k', 'tldr1', 'tldr2k', 'tldr2', 'tldr3k', 'tldr3']) ok((html.match(new RegExp('\\b' + k + ':"', 'g')) || []).length === 2, 'TL;DR key ' + k + ' is translated in EN and 繁中');
}

// --- primary action (design-lint E1, conv-509): the first screen leads into the claim check, and the eval record says so ---
{
  const hero = (html.match(/<div class="hero">([\s\S]*?)<\/div>\s*<section/) || [])[1] || '';
  const go = hero.search(/<a class="go" href="#check" data-i18n="chkTitle">/);
  ok(go !== -1, 'hero links to the claim check (a.go -> #check)');
  ok(go !== -1 && go < hero.indexOf('<ul class="tldr"'), 'the hero link sits above the TL;DR, so it stays on a 360x740 first screen');
  ok(/<section class="block" id="check">[\s\S]*?<form class="claim-form"[\s\S]*?<\/section>/.test(html), 'the hero link target #check holds the claim form');
  ok((html.match(/\bchkTitle:"[^"]+"/g) || []).length === 2, 'the hero link label is translated in EN and 繁中');
  let surfaces = [];
  try { surfaces = JSON.parse(fs.readFileSync(path.join(__dirname, 'dawn-design-eval.json'), 'utf8')).surfaces; } catch (e) { /* reported below */ }
  const entry = f => surfaces.find(x => x.surface === f) || { primaryAction: {} };
  ok(entry('index.html').primaryAction.selector === '.hero a.go[href="#check"]', 'dawn-design-eval.json names the hero link as the primary action of index.html');
  ok(!!entry('404.html').primaryAction.selector, 'dawn-design-eval.json covers 404.html');
  const routes = JSON.parse(fs.readFileSync(path.join(__dirname, '_routes.json'), 'utf8'));
  ok(!routes.exclude.some(r => r.endsWith('*') ? '/dawn-design-eval.json'.startsWith(r.slice(0, -1)) : r === '/dawn-design-eval.json'), 'dawn-design-eval.json is not published (off the _routes.json allowlist)');
}

// --- explanations (design-lint T7, conv-427): one short lead on the surface, the rest behind a closed <details> ---
{
  const weight = s => [...s].reduce((n, ch) => n + (/[\u3000-\u9fff\uf900-\ufaff]/.test(ch) ? 2 : 1), 0); // same count as the lint
  const values = k => [...html.matchAll(new RegExp('\\b' + k + ':("(?:[^"\\\\]|\\\\.)*")', 'g'))].map(m => JSON.parse(m[1]).replace(/<[^>]+>/g, ''));
  const folds = [...html.matchAll(/<details class="more"( open)?>([\s\S]*?)<\/details>/g)];
  const surface = html.replace(/<details class="more"[\s\S]*?<\/details>/g, '');
  ok(folds.length === 5 && folds.every(f => !f[1]), 'five explanation disclosures, all closed by default');
  for (const k of ['whatLead', 'chkLead', 'refLead', 'listIntro', 'goalLead']) {
    const v = values(k);
    ok(v.length === 2 && v.every(s => weight(s) > 0 && weight(s) < 80), 'surface lead ' + k + ' is under 80 weighted chars in EN and 繁中 (' + v.map(weight) + ')');
    ok(surface.includes('data-i18n="' + k + '"'), 'surface lead ' + k + ' is visible, outside any disclosure');
  }
  for (const [sum, keys] of [['whatMore', ['measure', 'whatBody']], ['chkMore', ['chkIntro']], ['refMore', ['refIntro']], ['goalMore', ['goalBody']], ['statusMore', ['statusBody']]]) {
    const f = folds.find(x => x[2].includes('<summary data-i18n="' + sum + '">'));
    ok(!!f && values(sum).length === 2, 'disclosure ' + sum + ' has a summary in EN and 繁中');
    for (const k of keys) ok(!!f && f[2].includes('data-i18n="' + k + '"') && !surface.includes('data-i18n="' + k + '"') && values(k).length === 2, 'full text ' + k + ' is kept, inside ' + sum + ' only');
  }
}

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


// --- claim check: fixture registry, offline, fail-if-broken ----------------------------------
(function () {
  const mk = (id, zh, en, value, gloss) => ({ id, label: 'canon', title: { en, zh }, value, valueLang: 'zh-Hant',
    source: { url: V.CANON_URL, section: zh, owner: 'fixture' }, resolve: V.resolveUrl(zh), taken: '2026-12-06', corrections: [],
    gloss: gloss ? { en: gloss, of: V.fingerprint(value) } : undefined });
  const fx = { updated: '2026-12-06', refs: [
    mk('dawn.canon.gate-ratchet', 'Gate + Ratchet', 'Gate + Ratchet', 'Gate：入口嗰道閘 — 咩入得嚟，要過證明關先算。Ratchet：入咗嚟嘅好嘢，鎖死，只准向前，唔准倒退。',
      'Gate: the gate at the entrance — nothing gets in without passing the proof check. Ratchet: good things that are in get locked and may only move forward, never back.'),
    mk('dawn.canon.open-school', 'Open School', 'Open School', '一間俾所有人（3 歲到 90 歲）嘅學校：完全免費、冇廣告、唔抽水。',
      'A school for everyone (age 3 to 90): completely free, no ads, no cut taken.'),
    mk('dawn.canon.one-attains-the-way', '一人得道', 'One attains the Way', '知識係世上唯一越分越多嘅財富：一個人得到嘅，可以零成本傳俾全人類。',
      'Knowledge is the only wealth in the world that grows the more it is shared.'),
    Object.assign(mk('dawn.canon.old', '舊節', 'Old section', '退休金計劃每年派息。'), { withdrawn: '2026-12-05' })
  ] };
  fx.refs.forEach(r => { if (!r.gloss) delete r.gloss; });
  const C = (c) => V.claimCheck(fx, c);

  // hits — Cantonese, English, mixed; the reason is the claim's own words, per field
  const h1 = C('學校係完全免費、冇廣告');
  ok(h1.state === 'found' && h1.hits[0].id === 'dawn.canon.open-school', 'hit (zh): free school → open-school');
  ok(h1.hits[0].words.includes('完全免費') && h1.hits[0].fields.canon.length > 0, 'hit (zh) explains itself: matched phrase 完全免費 in canon text');
  const h2 = C('Knowledge is the only wealth that grows when shared');
  ok(h2.state === 'found' && h2.hits[0].id === 'dawn.canon.one-attains-the-way' && h2.hits.length === 1, 'hit (en): knowledge wealth → one-attains-the-way only');
  ok(['Knowledge', 'wealth', 'grows', 'shared'].every(w => h2.hits[0].words.includes(w)) && h2.hits[0].fields.gloss, 'hit (en) lists the matched words and that they matched the gloss');
  const h3 = C('Open School 有冇廣告？');
  ok(h3.state === 'found' && h3.hits[0].id === 'dawn.canon.open-school' && h3.hits[0].fields.section, 'hit (mixed): heading words match the canon heading field');
  ok(C('ratchet: good things locked, only move forward').hits[0].id === 'dawn.canon.gate-ratchet', 'hit (en paraphrase) → gate-ratchet');
  ok(C('Dawn charges for every lesson but the school has ads').state === 'found', 'a claim that contradicts canon still finds canon (we show canon, we do not rule)');

  // near-misses — one shared word is not a match; nearest is explained, never served
  const n1 = C('The gate at the airport closes at 9pm');
  ok(n1.state === 'none' && n1.hits.length === 0, 'near-miss: one shared word ("gate") → 未有收錄, not a guess');
  ok(n1.near && n1.near.id === 'dawn.canon.gate-ratchet' && n1.near.words.join() === 'gate', 'near-miss names what little overlapped');
  ok(C('財富管理公司').state === 'none', 'near-miss (zh): one shared piece (財富) → 未有收錄');
  ok(C('退休金計劃每年派息').state === 'none', 'withdrawn ref is never an answer');

  // no-match / edge
  const z = C('What is the capital of France?');
  ok(z.state === 'none' && !z.near, 'no-match: unrelated claim → 未有收錄, nothing near');
  ok(C('the of and is').state === 'none' && C('the of and is').terms.length === 0, 'only stop words → no terms, 未有收錄');
  ok(C('   ').state === 'empty', 'empty claim → empty');
  ok(C('x'.repeat(V.CLAIM_MAX + 1)).state === 'too-long', 'over-long claim → too-long, nothing matched');
  ok(C('Dawn canon').state === 'none', 'names every ref shares (dawn, canon) never match on their own');
  ok(JSON.stringify(C('學校係完全免費')) === JSON.stringify(C('學校係完全免費')), 'deterministic: same claim, same answer');

  // ingest seed: a question for canon, written by the visitor, nothing stored here
  const seed = V.ingestSeed(fx, n1, '2026-12-06');
  ok(seed.kind === 'ingest-seed' && seed.claim === n1.claim && seed.state === 'none' && seed.registry.refs === 3 && seed.registry.updated === '2026-12-06', 'seed records claim, state and the registry it was checked against');
  ok(seed.cite === V.HOME + '?claim=' + encodeURIComponent(n1.claim), 'seed carries the claim citation URL (URL = state)');
  const iu = new URL(V.seedIssueUrl(seed));
  ok(iu.origin + iu.pathname === V.SEED_REPO + '/issues/new' && iu.searchParams.get('template') === 'ingest-seed.yml', 'seed opens the repo issue form');
  ok(iu.searchParams.get('claim') === n1.claim && JSON.parse(iu.searchParams.get('seed')).claim === n1.claim && /^\[ingest seed\] /.test(iu.searchParams.get('title')), 'issue form fields prefilled (claim, seed JSON, title)');
  const form = fs.readFileSync(path.join(__dirname, '.github', 'ISSUE_TEMPLATE', 'ingest-seed.yml'), 'utf8');
  ok(/\n\s+id: claim\n/.test(form) && /\n\s+id: seed\n/.test(form), 'issue form has the claim and seed fields the page prefills');

  // the real registry: every active ref is findable by its own canon heading + text start
  reg.refs.filter(r => !r.withdrawn).forEach(r => {
    const res = V.claimCheck(reg, r.value.slice(0, 40));
    ok(res.state === 'found' && res.hits[0].id === r.id, 'LIVE-REGISTRY: opening words of ' + r.id + ' find it first');
  });
})();

// --- API / MCP for AIs (answer.js + functions/): the same claimCheck, one call ------------------
// Fail-if-broken: the API's match part must equal vehicle.js claimCheck on the fixture claims
// (hit / near-miss / no-match), through the core, the HTTP handler and the MCP tool alike.
const A = require('./answer.js');
function apiTests() {
  const mk = (id, zh, en, value) => ({ id, label: 'canon', title: { en, zh }, value, valueLang: 'zh-Hant',
    source: { url: V.CANON_URL, section: zh, owner: 'fixture' }, resolve: V.resolveUrl(zh), taken: '2026-12-06', corrections: [] });
  const fx = { updated: '2026-12-06', refs: [
    mk('dawn.canon.gate-ratchet', 'Gate + Ratchet', 'Gate + Ratchet', 'Gate：入口嗰道閘 — 咩入得嚟，要過證明關先算。Ratchet：入咗嚟嘅好嘢，鎖死，只准向前，唔准倒退。'),
    mk('dawn.canon.open-school', 'Open School', 'Open School', '一間俾所有人（3 歲到 90 歲）嘅學校：完全免費、冇廣告、唔抽水。'),
    Object.assign(mk('dawn.canon.old', '舊節', 'Old section', '退休金計劃每年派息。'), { withdrawn: '2026-12-05' })
  ] };
  const canonPage = (edit) => '<main>' + fx.refs.filter(r => !r.withdrawn).map(r => '<h2>' + r.source.section + '</h2>\n<p>' + (edit ? edit(r) : r.value) + '</p>').join('\n') + '</main>';
  const canonFetch = (page) => () => { return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(page) }); };
  const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => k === 'checked' ? undefined : v));
  const FIX = [['hit', '學校係完全免費、冇廣告'], ['hit2', '鎖死只准向前，學校完全免費冇廣告'], ['near-miss', 'The gate at the airport closes at 9pm'],
    ['no-match', 'What is the capital of France?'], ['withdrawn', '退休金計劃每年派息']];
  const env = (reg) => ({ CF_PAGES_COMMIT_SHA: 'testsha', ASSETS: { fetch: (req) => {
    ok(new URL(req.url).pathname === '/refs.json', 'API reads the deployment\'s own /refs.json (no copy)');
    return Promise.resolve(new Response(JSON.stringify(reg), { headers: { 'content-type': 'application/json' } })); } } });
  const call = (kind, url, init, reg, f) => A.handle(kind, new Request('https://ov.test' + url, init), env(reg || fx), f || canonFetch(canonPage()));
  const rpc = (body, reg, f) => call('mcp', '/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, reg, f);

  ok(V.claimCheck(fx, FIX[1][1]).hits.length === 2, 'fixture hit2 has two hits (so hit order and count are tested)');
  return Promise.all(FIX.map(([kind, claim]) => {
    const c = V.claimCheck(fx, claim);
    const cnt = { n: 0 }, counted = () => { cnt.n++; return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(canonPage()) }); };
    return A.check(fx, claim, { fetch: counted }).then(a => {
      ok(a.state === c.state && a.state === (kind.startsWith('hit') ? 'found' : 'none'), 'API ' + kind + ': state == claimCheck (' + a.state + ')');
      ok(JSON.stringify(a.hits.map(h => h.id)) === JSON.stringify(c.hits.map(h => h.id)), 'API ' + kind + ': same hits, same order as claimCheck');
      ok(a.hits.every((h, i) => JSON.stringify(h.matched) === JSON.stringify({ words: c.hits[i].words, fields: c.hits[i].fields, terms: c.hits[i].terms, score: c.hits[i].score, cover: c.hits[i].cover })),
        'API ' + kind + ': matched words/fields/score == claimCheck');
      ok(JSON.stringify(a.near) === JSON.stringify(c.near), 'API ' + kind + ': near == claimCheck');
      ok(a.hits.every(h => { const r = V.findRef(fx, h.id); return h.value === r.value && h.resolve === r.resolve && h.cite === V.citeUrl(h.id) && h.label === r.label; }),
        'API ' + kind + ': each hit carries value, label, resolve, cite from the registry');
      ok(a.hits.every(h => h.live.state === 'match') && (a.hits.length ? cnt.n === 1 : cnt.n === 0), 'API ' + kind + ': live check per hit, one canon read per call (' + cnt.n + ')');
      ok(a.state === 'found' ? a.seed === null : (a.seed && a.seed.kind === 'ingest-seed' && a.seed.claim === claim && /\/issues\/new\?template=ingest-seed\.yml/.test(a.seed.file)),
        'API ' + kind + ': seed only for 未有收錄, with the issue-form link');
      // the same answer over HTTP and over MCP
      return Promise.all([
        call('check', '/api/check?claim=' + encodeURIComponent(claim)).then(r => r.json().then(j => [r, j])),
        rpc({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'check_claim', arguments: { claim } } }).then(r => r.json())
      ]).then(([[r, j], m]) => {
        ok(r.status === 200 && r.headers.get('access-control-allow-origin') === '*' && r.headers.get('x-openvehicle-version') === 'testsha', 'HTTP ' + kind + ': 200, CORS *, version header');
        ok(JSON.stringify(strip(j)) === JSON.stringify(strip(a)), 'HTTP /api/check ' + kind + ' == core answer');
        ok(m.id === 7 && m.result && !m.result.isError && JSON.stringify(strip(m.result.structuredContent)) === JSON.stringify(strip(a)) &&
          JSON.stringify(strip(JSON.parse(m.result.content[0].text))) === JSON.stringify(strip(a)), 'MCP check_claim ' + kind + ' == core answer (structured + text)');
      });
    });
  })).then(() => Promise.all([
    // live check is honest: changed canon -> changed + canon's new text; down -> unreachable; never "match"
    A.check(fx, FIX[0][1], { fetch: canonFetch(canonPage(r => r.value.replace('完全免費', '收少少錢'))) }).then(a =>
      ok(a.hits[0].live.state === 'changed' && /收少少錢/.test(a.hits[0].live.canonNow), 'API: canon changed → live changed with canon\'s new text')),
    A.check(fx, FIX[0][1], { fetch: () => Promise.reject(new Error('down')) }).then(a => ok(a.hits[0].live.state === 'unreachable', 'API: canon down → unreachable, not match')),
    A.check(fx, FIX[0][1], { fetch: canonFetch(canonPage()), live: false }).then(a => ok(a.hits[0].live.state === 'skipped', 'API live=0 → skipped (stated, not faked)')),
    call('check', '/api/check?claim=').then(r => r.json().then(j => ok(r.status === 400 && j.state === 'empty', 'HTTP empty claim → 400 empty'))),
    call('check', '/api/check?claim=' + 'x'.repeat(V.CLAIM_MAX + 1)).then(r => r.json().then(j => ok(r.status === 400 && j.state === 'too-long', 'HTTP over-long claim → 400 too-long'))),
    call('ref', '/api/ref?id=dawn.canon.gate-ratchet').then(r => r.json().then(j =>
      ok(r.status === 200 && j.state === 'found' && j.ref.value === fx.refs[0].value && j.cite === V.citeUrl('dawn.canon.gate-ratchet') && j.live.state === 'match', 'HTTP /api/ref → reference + live match'))),
    call('ref', '/api/ref?id=dawn.canon.old').then(r => r.json().then(j =>
      ok(r.status === 200 && j.ref.withdrawn === '2026-12-05' && j.live.state === 'missing', 'HTTP /api/ref withdrawn → still resolves, live says missing'))),
    call('ref', '/api/ref?id=dawn.canon.nope').then(r => r.json().then(j => ok(r.status === 404 && j.state === 'none', 'HTTP /api/ref unknown → 404 none (未有收錄)'))),
    A.handle('check', new Request('https://ov.test/api/check?claim=x'), { ASSETS: { fetch: () => Promise.resolve(new Response('', { status: 500 })) } }).then(r =>
      ok(r.status === 503, 'registry unreachable → 503, never an empty "none"')),
    call('check', '/api/check', { method: 'OPTIONS' }).then(r => ok(r.status === 204 && r.headers.get('access-control-allow-origin') === '*', 'CORS preflight → 204')),
    // MCP protocol seams
    rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } } }).then(r => r.json()).then(j =>
      ok(j.result.protocolVersion === '2025-03-26' && j.result.capabilities.tools && j.result.serverInfo.name === 'openvehicle' && /dawnsci\.dawnstudio\.app/.test(j.result.instructions), 'MCP initialize: negotiates version, tools capability, names DawnSci')),
    rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } }).then(r => r.json()).then(j => ok(j.result.protocolVersion === A.PROTOCOLS[0], 'MCP initialize: unknown version → latest supported')),
    rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }).then(r => r.json()).then(j =>
      ok(j.result.tools.map(t => t.name).join() === 'check_claim,get_reference' && j.result.tools.every(t => t.inputSchema.type === 'object' && t.annotations.readOnlyHint) &&
        /dawnsci\.dawnstudio\.app/.test(j.result.tools[0].description), 'MCP tools/list: check_claim + get_reference, read-only, DawnSci named')),
    rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_reference', arguments: { id: 'dawn.canon.open-school' } } }).then(r => r.json()).then(j =>
      ok(j.result.structuredContent.ref.id === 'dawn.canon.open-school' && j.result.structuredContent.live.state === 'match', 'MCP get_reference → reference + live check')),
    rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }).then(r => ok(r.status === 202, 'MCP notification → 202, no body')),
    rpc({ jsonrpc: '2.0', id: 4, method: 'resources/list' }).then(r => r.json()).then(j => ok(j.error && j.error.code === -32601, 'MCP unknown method → -32601')),
    rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } }).then(r => r.json()).then(j => ok(j.error && j.error.code === -32602, 'MCP unknown tool → -32602')),
    call('mcp', '/mcp', { method: 'POST', body: '{oops' }).then(r => r.json().then(j => ok(r.status === 400 && j.error.code === -32700, 'MCP bad JSON → -32700'))),
    call('mcp', '/mcp', { method: 'GET' }).then(r => ok(r.status === 405 && /POST/.test(r.headers.get('allow')), 'MCP GET → 405 (no SSE stream), Allow: POST')),
    // the Pages Functions are thin wrappers over answer.js: no second matcher anywhere
    Promise.all(['functions/api/check.js', 'functions/api/ref.js', 'functions/mcp.js'].map(f => import(path.join(__dirname, f)).then(m => [f, m]))).then(ms => {
      ms.forEach(([f, m]) => ok(typeof m.onRequest === 'function' && /answer\.js'/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f + ' wraps answer.js'));
      return ms[0][1].onRequest({ request: new Request('https://ov.test/api/check?claim=' + encodeURIComponent(FIX[2][1]) + '&live=0'), env: env(fx) })
        .then(r => r.json()).then(j => ok(j.state === 'none' && j.near.id === 'dawn.canon.gate-ratchet', 'functions/api/check.js answers through answer.js'));
    }),
    Promise.resolve().then(() => {
      const src = fs.readFileSync(path.join(__dirname, 'answer.js'), 'utf8');
      ok(/V\.claimCheck\(reg, claim\)/.test(src) && /V\.liveCheck\(/.test(src) && !/function claimTerms|function stem|new RegExp/.test(src), 'answer.js uses vehicle.js claimCheck/liveCheck, defines no matcher of its own');
      const llms = fs.readFileSync(path.join(__dirname, 'llms.txt'), 'utf8');
      ok(/\/api\/check\?claim=/.test(llms) && /\/api\/ref\?id=/.test(llms) && /\/mcp/.test(llms) && /https:\/\/dawnsci\.dawnstudio\.app\//.test(llms), 'llms.txt documents API + MCP and names DawnSci (sibling bridge)');
      ok(/<link rel="alternate" type="text\/plain" href="\/llms\.txt"/.test(html), 'page links llms.txt');
    })
  ]));
}

// --- rate limit: every Pages Function goes through functions/_middleware.js → ratelimit.js (ported from OpenCanon) ---
// Each endpoint is driven exactly as Pages chains it: middleware → ctx.next() → the real functions/<endpoint>.js.
const RL = require('./ratelimit.js');
async function rateLimitTests() {
  const mwSrc = fs.readFileSync(path.join(__dirname, 'functions', '_middleware.js'), 'utf8');
  ok(/^import RL from '\.\.\/ratelimit\.js';$/m.test(mwSrc) && /^export const onRequest = \[publish, RL\.middleware\(\)\];$/m.test(mwSrc), 'functions/_middleware.js applies the rate limit to every Pages Function');
  // It loads only as Pages bundles it (it imports JSON); test-publish.js loads and runs it.
  const listFns = (d) => fs.readdirSync(path.join(__dirname, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? listFns(d + '/' + e.name) : [d + '/' + e.name]);
  ok(listFns('functions').sort().join() === 'functions/_middleware.js,functions/api/check.js,functions/api/ref.js,functions/mcp.js', 'functions/ holds only the middleware + the 3 endpoints (a new endpoint must be added to the rate-limit tests)');
  ok(RL.MAX === 60 && RL.WINDOW_MS === 60000, 'rate limit: 60 per 60 s');
  const reg = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs.json'), 'utf8'));
  const env = { CF_PAGES_COMMIT_SHA: 'testsha', ASSETS: { fetch: () => Promise.resolve(new Response(JSON.stringify(reg), { headers: { 'content-type': 'application/json' } })) } };
  const EP = [
    { name: '/api/check', file: 'functions/api/check.js', url: '/api/check?live=0&claim=' + encodeURIComponent('學校係完全免費'), init: {}, mcp: false },
    { name: '/api/ref', file: 'functions/api/ref.js', url: '/api/ref?live=0&id=dawn.canon.gate-ratchet', init: {}, mcp: false },
    { name: '/mcp', file: 'functions/mcp.js', url: '/mcp', init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }, mcp: true }
  ];
  const fakeCache = () => { const m = new Map(); return { m, match: async u => m.has(u) ? new Response(m.get(u)) : undefined, put: async (u, r) => { m.set(u, await r.text()); } }; };
  for (const ep of EP) {
    const fn = (await import(path.join(__dirname, ep.file))).onRequest;
    const req = (ip, method) => {
      const h = Object.assign({}, ep.init.headers || {}, ip ? { 'cf-connecting-ip': ip } : {});
      const m = method || ep.init.method || 'GET';
      return new Request('https://ov.test' + ep.url, { method: m, headers: h, body: m === 'POST' ? ep.init.body : undefined });
    };
    const via = (mw, ip, method) => { const request = req(ip, method); return mw({ request, env, next: () => fn({ request: req(ip, method), env }) }); };
    let clock = 1e6;
    const mw = RL.middleware({ now: () => clock, cache: null });
    let statuses = [];
    for (let i = 0; i < RL.MAX; i++) statuses.push((await via(mw, '1.1.1.1')).status);
    ok(statuses.every(s => s === 200), 'rate limit ' + ep.name + ': requests 1..60 in the window pass (200)');
    let h = await via(mw, '1.1.1.1');
    const hb = await h.json();
    const bodyOk = ep.mcp ? (hb.jsonrpc === '2.0' && hb.error && hb.error.data.status === 429 && hb.error.data.retryAfter === 60 && /Too many requests/.test(hb.error.message))
      : (hb.state === 'rate-limited' && hb.status === 429 && hb.retryAfter === 60 && /Too many requests/.test(hb.error));
    ok(h.status === 429 && bodyOk && h.headers.get('retry-after') === '60' && /application\/json/.test(h.headers.get('content-type')) && h.headers.get('access-control-allow-origin') === '*',
      'rate limit ' + ep.name + ': request 61 in the window → 429, JSON body (' + (ep.mcp ? 'JSON-RPC' : 'API') + ' shape), Retry-After, CORS-open');
    ok((await via(mw, '2.2.2.2')).status === 200, 'rate limit ' + ep.name + ': another client IP has its own bucket');
    ok((await via(mw, '1.1.1.1', 'OPTIONS')).status === 204, 'rate limit ' + ep.name + ': OPTIONS preflight is not counted or blocked');
    clock += 30000;
    h = await via(mw, '1.1.1.1');
    ok(h.status === 429 && h.headers.get('retry-after') === '30', 'rate limit ' + ep.name + ': still 429 mid-window, Retry-After counts down');
    clock += 30000;
    h = await via(mw, '1.1.1.1');
    ok(h.status === 200 && h.headers.get('x-ratelimit-limit') === '60' && h.headers.get('x-ratelimit-remaining') === '59', 'rate limit ' + ep.name + ': a new window opens after 60 s (passing responses carry x-ratelimit-*)');
    for (let i = 0; i < 60; i++) await via(mw, null);
    ok((await via(mw, null)).status === 429, 'rate limit ' + ep.name + ': no client IP header → one shared bucket, still limited (never unlimited)');
    // Layer 2: several isolates on one edge share the Cache API count (live, layer 1 alone let 72 calls through).
    const shared = fakeCache();
    clock = 6e6; // aligned: 6e6 / 60000 = window 100 exactly
    const isoA = RL.middleware({ now: () => clock, cache: shared }), isoB = RL.middleware({ now: () => clock, cache: shared });
    statuses = [];
    for (let i = 0; i < 60; i++) statuses.push((await via(i % 2 ? isoA : isoB, '3.3.3.3')).status);
    ok(statuses.every(s => s === 200) && isoA.limiter.size() === 1 && [...shared.m.values()].join() === '60', 'rate limit ' + ep.name + ' across isolates: 60 calls over two isolates pass, the shared count reads 60');
    clock += 15000;
    h = await via(isoA, '3.3.3.3');
    ok(h.status === 429 && h.headers.get('retry-after') === '45', 'rate limit ' + ep.name + ' across isolates: call 61 → 429 although each isolate saw only 30 (Retry-After = end of the aligned window)');
    ok((await via(isoB, '4.4.4.4')).status === 200, 'rate limit ' + ep.name + ' across isolates: another IP is not affected');
    clock += 45000;
    ok((await via(isoB, '3.3.3.3')).status === 200, 'rate limit ' + ep.name + ' across isolates: the next aligned window passes again');
    const broken = RL.middleware({ now: () => clock, cache: { match: async () => { throw new Error('cache down'); }, put: async () => {} } });
    const ce = console.error; console.error = () => {};
    statuses = [];
    for (let i = 0; i < 61; i++) statuses.push((await via(broken, '5.5.5.5')).status);
    console.error = ce;
    ok(statuses.slice(0, 60).every(s => s === 200) && statuses[60] === 429, 'rate limit ' + ep.name + ': a cache error falls back to the in-memory limit (still 429 at 61, never unlimited)');
  }
  const big = RL.limiter({ now: () => 0 });
  for (let i = 0; i < RL.KEEP + 5; i++) big.rateLimit('k' + i);
  ok(big.size() <= RL.KEEP, 'rate limit: the key store stays bounded (' + big.size() + ' ≤ ' + RL.KEEP + ')');
}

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
  (html.match(/<script>([\s\S]*?)<\/script>/g) || []).forEach((sc, i) => {
    let err = null; try { new (require('vm').Script)(sc.replace(/^<script>|<\/script>$/g, '')); } catch (e) { err = e.message; }
    ok(!err, 'inline script ' + (i + 1) + ' parses: ' + err);
  });
  ok(!/first release in preparation/.test(html), 'STATUS no longer says "first release in preparation"');
  const counts = (html.match(/(\d+) references live/g) || []).map(x => parseInt(x, 10));
  ok(counts.length >= 3 && counts.every(n => n === active.length), 'STATUS count == active refs in refs.json (static, en, zh): ' + counts.join(','));
  ok(!/correction history and the API for AIs are not built yet/i.test(html) && !/Claim check、更正歷史同 AI 用嘅 API 未做/.test(html), 'STATUS no longer claims correction history is unbuilt');
  ok((html.match(/<strong>Done<\/strong> — every canon section/g) || []).length === 2 && /<strong>已完成<\/strong> — canon 每一節/.test(html), 'ROADMAP marks step 2 done (static, en, zh)');
  ok((html.match(/<strong>Done<\/strong> — claim check/g) || []).length === 2 && /<strong>已完成<\/strong> — Claim check/.test(html), 'ROADMAP marks step 3 (claim check) done (static, en, zh)');
  ok((html.match(/<strong>Done<\/strong> — API \/ MCP for AIs/g) || []).length === 2 && /<strong>已完成<\/strong> — API \/ MCP/.test(html), 'ROADMAP marks step 4 (API / MCP) done (static, en, zh)');
  ok((html.match(/<strong>Next<\/strong> — stable section anchors/g) || []).length === 2 && /<strong>下一步<\/strong> — canon 頁本身嘅穩定/.test(html), 'ROADMAP names stable canon anchors as next');
  ok(!/API \/ MCP for AIs is not built yet/.test(html) && !/AI 用嘅 API \/ MCP 未做/.test(html), 'STATUS no longer claims the API is unbuilt');
  ok((html.match(/API \+ MCP for AIs live \(2026-12-06\)/g) || []).length === 2 && /AI 用嘅 API \+ MCP 已上線/.test(html), 'STATUS line says API + MCP is live');
  ok(!/Claim check and the API for AIs are not built yet/.test(html) && !/Claim check 同 AI 用嘅 API 未做/.test(html), 'STATUS no longer claims claim check is unbuilt');
  ok((html.match(/claim check live;/g) || []).length === 2, 'STATUS line says claim check is live');
  ok(/<section class="block" id="check">/.test(html) && /data-claim="input"/.test(html) && /name="claim"/.test(html), 'page has the claim box (?claim= form)');
  ok(/V\.claimCheck\(reg, text\)/.test(html) && /V\.liveCheck\(h\.ref, canonFetch\)/.test(html), 'claim box uses vehicle.js claimCheck on refs.json + live canon check (no private copy)');
  ['refTitle', 'st_match', 'st_changed', 'st_unreachable', 'st_unknown', 'roadSteps', 'listTitle', 'listIntro',
   'corr_changed', 'corr_withdrawn', 'corr_restored', 'corr_pending', 'corr_earlier',
   'chkTitle', 'chkIntro', 'chkPh', 'chkGo', 'chkFound1', 'chkFoundN', 'chkWhy', 'f_section', 'f_canon', 'f_title', 'f_gloss',
   'chkGapTitle', 'chkGapBody', 'chkNear', 'chkSeedBody', 'chkSeedFile', 'chkSeedCopy', 'chkTooLong', 'chkNoTerms', 'chkUnreach', 'chkLoading'].forEach(k => {
    ok((html.match(new RegExp('\\b' + k + ':', 'g')) || []).length === 2, 'I18N key ' + k + ' in both en and zh');
  });
  ok(fs.existsSync(path.join(__dirname, 'docs', 'FOUNDING-BRIEF.md')), 'founding brief is in the repo');
  // OpenCanon shared read client (OpenCanon step 3): the registry status line reads through the ONE client
  ok(html.includes('var OPENCANON = "https://opencanon.dawnstudio.app/v1/canon.mjs"') && /import\(OPENCANON\)/.test(html), 'registry line imports the shared OpenCanon client from its versioned URL');
  ok(/C\.read\("registry"\)/.test(html) && /x\.C\.product\(res\.value, SELF\)/.test(html) && /SELF = "openvehicle"/.test(html), 'registry line uses the client\'s read() + product() for its own entry (no private matcher)');
  ok(!/function parseRegistry|dawnstudio\.app\/products\.json/.test(html) && !fs.existsSync(path.join(__dirname, 'canon.js')) && !fs.existsSync(path.join(__dirname, 'canon.mjs')), 'no copy of the OpenCanon client in this repo');
  ok(/\.catch\(function\(e\)\{ return \{ r: \{ ok: false/.test(html) && /data-oc="retry"/.test(html) && /class="regline"[^>]*aria-busy="true"/.test(html), 'registry line: failed import is shown (unreachable + retry), skeleton while reading');
  ok(/\.pill\[data-state="listed"\]/.test(html) && /window\.OVReg\.paint\(\)/.test(html), 'registry pill has its own state style and repaints on language switch');
  ['oc_reading', 'oc_retry', 'oc_unreach', 'oc_line', 'oc_err', 'oc_missing', 'oc_st_live', 'oc_st_trial', 'oc_st_building', 'oc_st_gelled'].forEach(k =>
    ok((html.match(new RegExp('\\b' + k + ':', 'g')) || []).length === 2, 'I18N key ' + k + ' in both en and zh'));

  // --- app icons: one field to the edge, mark inside the crop circle ---
  require('./test-icons.js')(ok);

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
}).then(apiTests).then(rateLimitTests).then(() => require('./test-mcp.js')(ok)).then(() => require('./test-edges.js')(ok)).then(() => require('./test-cli.js')(ok)).then(() => require('./test-page.js')(ok)).then(() => require('./test-ratelimit.js')(ok)).then(() => require('./test-gates.js')(ok)).then(() => require('./test-rules.js')(ok)).then(() => require('./test-workflow.js')(ok)).then(() => require('./test-publish.js')(ok)).then(() => require('./test-page-state.js')(ok)).then(() => {
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
});
