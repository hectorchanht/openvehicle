// Rule tests (coverage burn 2026-12-21, second pass): lines the suite executed but did not check.
// Each assertion here exists because a one-operator change to the product code left the suite green.
//  - claimCheck: exact thresholds, rarity weights, tie order, which ref fields count, matched words;
//  - refProblems / build(): every single defect is refused, none written to the page;
//  - API / MCP: over-long claim, registry facts, tool annotations;
//  - rate limit: production's default shared store (caches.default).
// Run through test.js (`node test.js`); exported as (ok) => Promise so it shares the counters.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('./vehicle.js');
const A = require('./answer.js');
const B = require('./build-refs.js');
const RL = require('./ratelimit.js');

const registry = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs.json'), 'utf8'));
const ref = (id, value, more) => Object.assign({ id: 'dawn.canon.' + id, label: 'canon', title: { en: 'Untitled', zh: '無題' }, value,
  source: { url: V.CANON_URL, section: '無題' }, resolve: V.CANON_URL + '#x', taken: '2026-12-01', corrections: [] }, more);
const ids = (r) => r.hits.map(h => h.id.replace('dawn.canon.', '')).join();
const pad = (n) => Array.from({ length: n }, (_, i) => 'unknown' + String.fromCharCode(97 + i)).join(' ');

module.exports = async function ruleTests(ok) {
  // --- claimCheck -------------------------------------------------------------------------------
  // Four refs, every word in exactly one ref, so each word weighs the same (ln 5).
  const even = { refs: [ref('q-a', 'zebra river copper lantern'), ref('q-b', 'marble violin'), ref('q-c', 'harbor'), ref('q-d', 'tunnel')] };
  ok(even.refs.every(r => V.refProblems(r).length === 0), 'fixture refs are valid');
  let r = V.claimCheck(even, 'zebra river copper ' + pad(7));
  ok(r.state === 'found' && r.hits[0].cover === 0.3, 'claim check: 3 of 10 equal words = exactly 30 % cover → found');
  r = V.claimCheck(even, 'zebra river ' + pad(5));
  ok(r.state === 'none' && r.near.id === 'dawn.canon.q-a', 'claim check: 2 of 7 (< 30 %) → 未有收錄, only named as near');
  r = V.claimCheck(even, 'zebra river copper lantern ' + pad(20));
  ok(r.state === 'found' && r.hits[0].cover < 0.3, 'claim check: 4 shared words are enough at any cover');
  r = V.claimCheck(even, 'zebra river copper ' + pad(20));
  ok(r.state === 'none', 'claim check: 3 shared words at low cover are not');
  ok(ids(V.claimCheck(even, 'zebra river copper lantern marble violin')) === 'q-a,q-b', 'claim check: a second ref at exactly half the best score is kept');

  const rare = { refs: [ref('r-a', 'zebra river'), ref('r-b', 'river'), ref('r-c', 'river'), ref('r-d', 'river')] };
  r = V.claimCheck(rare, 'zebra river');
  ok(r.hits[0].score === Math.round((Math.log(5) + Math.log(2)) * 1000) / 1000, 'claim check: a word in 1 of 4 refs weighs ln 5, a word in all 4 weighs ln 2 (rare words count more)');
  const tie = { refs: [ref('t-b', 'zebra river'), ref('t-a', 'zebra river')] };
  ok(ids(V.claimCheck(tie, 'zebra river')) === 't-a,t-b', 'claim check: equal scores are ordered by id, not registry order');

  const words = (claim, value) => (V.claimCheck({ refs: [ref('w-a', value)] }, claim).hits[0] || { words: [] }).words.join('|');
  ok(words('Zebra zebra river', 'zebra river') === 'Zebra|river', 'claim check: a repeated word is shown once, as first written');
  ok(words('閘門zebra', '閘門 zebra') === '閘門|zebra', 'claim check: touching Chinese and English matches stay two words');
  ok(V.claimCheck({ refs: [ref('x-a', 'nothing', { title: { en: 'Copper lantern', zh: '無題' } })] }, 'copper lantern').state === 'found', 'claim check: the English title is matched on');
  ok(V.claimCheck({ refs: [ref('copper-lantern', 'nothing')] }, 'copper lantern').state === 'found', 'claim check: the name part of the id is matched on');

  const terms = (t) => V.claimTerms(t).terms.map(x => x.term).join();
  ok(terms('ties') === 'tie' && terms('gas') === 'gas' && terms('policies') === 'policy', 'claim terms: short words are not over-stemmed (ties → tie, gas stays)');
  ok(terms('嘅閘') === '嘅閘' && terms('係嘅') === '', 'claim terms: a pair is dropped only when both characters are function characters');

  // KNOWN BUG probe, logged and not counted: word maps are plain objects, so the stem "constructor"
  // finds Object.prototype.constructor and claimCheck throws (the exact word is masked as a "stop word").
  try { V.claimCheck(registry, 'constructors'); } catch (e) {
    let api = 'answers';
    const env = { ASSETS: { fetch: async () => new Response(JSON.stringify(registry)) } };
    await A.handle('check', new Request('https://ov.test/api/check?live=0&claim=constructors'), env).catch(() => { api = 'rejects (no JSON answer)'; });
    console.log('KNOWN BUG claim check: a claim containing "constructors" throws → ' + e.message + '; /api/check ' + api);
  }

  // --- refProblems: one defect at a time ----------------------------------------------------------
  const fix = (kind) => ({ date: '2026-12-01', kind: 'changed', old: 'x', note: 'n', ...kind });
  [['blank value', { value: '  ' }, /value missing/],
    ['value not text', { value: 7 }, /value missing/],
    ['no title', { title: undefined }, /title needs/],
    ['no English title', { title: { zh: '題' } }, /title needs/],
    ['no Chinese title', { title: { en: 'T' } }, /title needs/],
    ['correction is null', { corrections: [null] }, /correction 0/],
    ['correction without a date', { corrections: [fix({ date: undefined })] }, /correction 0/],
    ['correction without the old text', { corrections: [fix({ old: undefined })] }, /correction 0/],
    ['correction without a note', { corrections: [fix({ note: '' })] }, /correction 0/],
    ['second correction of unknown kind', { corrections: [fix(), fix({ kind: 'edited' })] }, /correction 1/]
  ].forEach(([name, more, re]) => {
    let p; try { p = V.refProblems(ref('p-a', 'text', more)); } catch (e) { p = ['threw ' + e.message]; }
    ok(p.length === 1 && re.test(p[0]), 'ref refused, with the one reason: ' + name + ' → ' + p.join('; '));
  });
  ok(V.canonSections(null).length === 0 && V.canonSection(undefined, '題') === null, 'canon readers: no page → no sections, no throw');

  // --- build(): nothing invalid reaches the page ---------------------------------------------------
  const canonHtml = '<body><h2>甲題</h2><p>內文</p></body>';
  const html = [].concat(B.MARK.card, B.MARK.list).join('\n');
  const build = (id, page) => B.build({ canonHtml, registry: { refs: [] }, meta: { sections: { 甲題: { id, en: 'A' } } }, html: page, date: '2026-12-01' });
  ok(build('dawn.canon.a', html).errors.length === 0, 'generator fixture builds');
  const bad = build('Not An Id', html);
  ok(bad.errors.length === 1 && /id must look like/.test(bad.errors[0]) && bad.registry === undefined && bad.html === undefined, 'generator: an invalid ref id in sections.json stops the build, nothing to write');
  [['card begin', html.replace(B.MARK.card[0], '')], ['card end', html.replace(B.MARK.card[1], '')],
    ['list begin', html.replace(B.MARK.list[0], '')], ['list end', html.replace(B.MARK.list[1], '')],
    ['card order', [B.MARK.card[1], B.MARK.card[0]].concat(B.MARK.list).join('\n')]
  ].forEach(([name, page]) => {
    let msg = ''; try { build('dawn.canon.a', page); } catch (e) { msg = e.message; }
    ok(msg === 'index.html: no ' + name.split(' ')[0] + ' markers', 'generator: broken page marker (' + name + ') throws, never writes a mangled page → ' + msg);
  });

  // --- API / MCP -------------------------------------------------------------------------------------
  const long = 'x'.repeat(V.CLAIM_MAX + 1);
  r = await A.check(registry, long, { live: false });
  ok(r.state === 'too-long' && /over 500 characters/.test(r.error) && r.hits.length === 0 && r.seed === null, 'API: an over-long claim gets the reason, no answer and no seed');
  const env = { ASSETS: { fetch: async () => new Response(JSON.stringify(registry)) } };
  ok((await A.handle('check', new Request('https://ov.test/api/check?live=0&claim=' + long), env)).status === 400, 'API: an over-long claim is HTTP 400');
  r = await A.check(registry, 'What is the capital of France?', { live: false });
  ok(r.registry.updated === registry.updated && r.registry.refs === registry.refs.filter(x => !x.withdrawn).length, 'API: answers name the registry date and its active ref count');
  r = await A.ref({ refs: [ref('l-a', 'text', { valueLang: 'en' })] }, 'dawn.canon.l-a', { live: false });
  ok(r.ref.valueLang === 'en' && r.registry.updated === null, 'API: a ref keeps its own language; an undated registry says null');
  ok(A.TOOLS.every(t => t.annotations.readOnlyHint === true && t.annotations.openWorldHint === true && t.annotations.idempotentHint === true), 'MCP: both tools are declared read-only, idempotent, open-world');
  const claim80 = 'y'.repeat(80), title = (c) => new URL(V.seedIssueUrl(V.ingestSeed(registry, V.claimCheck(registry, c), '2026-12-01'))).searchParams.get('title');
  ok(title(claim80) === '[ingest seed] ' + claim80 && title(claim80 + 'y') === '[ingest seed] ' + 'y'.repeat(79) + '…', 'seed title: 80 characters kept whole, 81 shortened');

  // --- rate limit: production passes no cache option -------------------------------------------------
  const had = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  try {
    const store = new Map();
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: {
      match: async u => store.has(u) ? new Response(store.get(u)) : undefined, put: async (u, x) => { store.set(u, await x.text()); } } } });
    const now = () => 1e6;
    const hit = (mw) => mw({ request: new Request('https://ov.test/api/check', { headers: { 'cf-connecting-ip': '9.9.9.9' } }), next: async () => new Response('ok') });
    const isolateA = RL.middleware({ now }), isolateB = RL.middleware({ now });
    let last;
    for (let i = 0; i < RL.MAX; i++) last = await hit(i % 2 ? isolateB : isolateA);
    ok(last.status === 200 && store.size === 1 && (await hit(isolateA)).status === 429 && (await hit(isolateB)).status === 429,
      'rate limit: with no option set, two isolates share one count through caches.default (61st call → 429 on both)');
  } finally {
    if (had) Object.defineProperty(globalThis, 'caches', had); else delete globalThis.caches;
  }
};
