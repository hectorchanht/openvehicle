// Edge-path tests (coverage burn 2026-12-07): branches test.js does not reach — validator
// branches, generator errors, rendering/escaping, claim-check limits, API/MCP seams (batch,
// ping, invalid requests, registry down inside MCP, method guards). Offline, fixtures only.
// Run through test.js (`node test.js`); exported as (ok) => Promise so it shares the counters.
'use strict';
const V = require('./vehicle.js');
const B = require('./build-refs.js');
const A = require('./answer.js');

module.exports = function edgeTests(ok) {
  const CU = V.CANON_URL;
  const mk = (id, zh, value, extra) => Object.assign({ id, label: 'canon', title: { en: zh, zh }, value, valueLang: 'zh-Hant',
    source: { url: CU, section: zh, owner: 'fixture' }, resolve: V.resolveUrl(zh), taken: '2026-12-06', corrections: [] }, extra || {});
  const base = mk('dawn.canon.edge', 'Edge', '邊界測試文字。');
  const bad = (patch) => Object.assign(JSON.parse(JSON.stringify(base)), patch);
  const has = (r, re) => V.refProblems(r).some(p => re.test(p));

  // --- refProblems: every branch bites ------------------------------------------------
  ok(V.refProblems(base).length === 0, 'edge fixture ref is valid');
  ok(V.refProblems(null).join() === 'not an object' && V.refProblems('x').join() === 'not an object', 'non-object ref → not an object');
  ok(has(bad({ title: { en: 'x' } }), /title needs en and zh/), 'title without zh is rejected');
  ok(has(bad({ resolve: 'https://dawnstudio.app/other#:~:text=Edge' }), /resolve must point at the source page/), 'resolve on canon host but another page is rejected');
  ok(has(bad({ taken: '2026/12/06' }), /taken/), 'taken not YYYY-MM-DD is rejected');
  ok(has(bad({ corrections: 'none' }), /corrections must be a list/), 'corrections not a list is rejected');
  ok(has(bad({ corrections: [{ date: '2026-12-06', kind: 'edited', old: 'x', note: 'n' }] }), /correction 0/), 'correction with unknown kind is rejected');
  ok(has(bad({ corrections: [{ date: '2026-12-06', kind: 'changed', old: 1, note: 'n' }] }), /correction 0/), 'correction whose old text is not a string is rejected');
  ok(has(bad({ value: '   ' }), /value missing/), 'whitespace-only value is rejected');
  ok(has(bad({ id: 'dawn.canon' }), /id must/) && has(bad({ id: 'Dawn.Canon.X' }), /id must/), 'id without a name / with capitals is rejected');
  ['http://dawnstudio.app/canon', 'https://dawnstudio.app.evil.com/canon', 'https://evil.com/dawnstudio.app/', 'https://dawnstudio.app'].forEach(u =>
    ok(has(bad({ source: { url: u, section: 'Edge' }, resolve: u + '#x' }), /source needs/), 'source URL rejected: ' + u));
  ok(!has(bad({ source: { url: 'https://DawnStudio.app/canon', section: 'Edge' }, resolve: 'https://DawnStudio.app/canon#x' }), /source needs/), 'canon host match is case-insensitive');
  ok(V.refProblems(bad({ gloss: { en: 'gloss', of: V.fingerprint(base.value) } })).length === 0, 'gloss of the exact quoted text is accepted');
  ok(V.findRef(null, 'x') === null && V.findRef({}, 'x') === null, 'findRef on a missing registry → null');

  // --- text helpers ----------------------------------------------------------------------
  ok(V.decode('&amp;lt;b&amp;gt;') === '&lt;b&gt;', 'decode does not double-decode (&amp;lt; → &lt;)');
  ok(V.decode(' a <b>b</b>\n\n c&nbsp;d ') === 'a b c d', 'decode strips tags and collapses whitespace');
  ok(/^[0-9a-f]{8}$/.test(V.fingerprint('閘一。')) && V.fingerprint('閘<strong>一</strong>。') === V.fingerprint('閘一。'), 'fingerprint: 8 hex, markup-insensitive');
  ok(V.fingerprint('閘一。') !== V.fingerprint('閘二。'), 'fingerprint changes when the text changes');
  ok(V.esc('<a href="x">&</a>') === '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;', 'esc escapes < > " &');
  ok(V.resolveUrl('Gate + Ratchet') === CU + '#:~:text=Gate%20%2B%20Ratchet', 'resolveUrl: space and + encoded');
  ok(V.resolveUrl("a-b!'()*") === CU + '#:~:text=a%2Db%21%27%28%29%2A', 'resolveUrl: text-fragment specials (- ! \' ( ) *) percent-encoded');
  ok(V.citeUrl('a b&c') === V.HOME + '?ref=a%20b%26c', 'citeUrl encodes the id');
  ok(V.canonSections(null).length === 0 && V.canonSection(null, 'x') === null, 'canon readers on a non-string page → empty / null');
  ok(V.canonSection('<h2>A.B</h2><p>right</p><h2>AxB</h2><p>wrong</p>', 'AxB') === 'wrong' && V.canonSection('<h2>AxB</h2><p>x</p>', 'A.B') === null,
    'canonSection treats the section name literally (regex specials escaped)');
  ok(V.canonSection('<h2>S</h2><div><span>only text</span></div>', 'S') === 'only text', 'a <div> with no <p> is read as one text');

  // --- correctionsHtml ---------------------------------------------------------------------
  const W = { none: 'None <yet>', changed: 'C', withdrawn: 'W', restored: 'R', pending: 'P', earlier: 'E' };
  ok(V.correctionsHtml({ corrections: [] }, W) === 'None &lt;yet&gt;', 'no corrections → escaped "none" text');
  const ch = V.correctionsHtml({ corrections: [{ date: '2026-12-01', kind: 'changed', old: '<script>x</script>', note: 'n' },
    { date: '2026-12-03', kind: 'withdrawn', old: 'y', note: 'n' }] }, W, { date: '2026-12-05', old: 'z' });
  const kinds = (ch.match(/data-kind="([a-z]+)"/g) || []).join();
  ok(kinds === 'data-kind="pending",data-kind="withdrawn",data-kind="changed"', 'corrections newest first, pending on top (' + kinds + ')');
  ok(ch.indexOf('<script>') === -1 && ch.indexOf('&lt;script&gt;x&lt;/script&gt;') !== -1, 'earlier canon text is escaped (no HTML injection from canon)');
  ok(V.correctionsHtml({ corrections: [{ date: '2026-12-01', kind: 'changed', old: 'o', note: 'own note' }] }, { none: '', earlier: 'E' }).indexOf('own note') !== -1,
    'missing word for a kind falls back to the correction note');

  // --- applyCanon: generator error paths and combined transitions --------------------------
  const D = '2026-12-07';
  ok(/appears twice/.test(V.applyCanon([], [{ section: 'a', text: '1' }, { section: 'a', text: '2' }], { a: { id: 'dawn.canon.a' } }, D).errors.join()),
    'same canon heading twice → error');
  ok(/duplicate id dawn\.canon\.a/.test(V.applyCanon([], [{ section: 'a', text: '1' }, { section: 'b', text: '2' }], { a: { id: 'dawn.canon.a' }, b: { id: 'dawn.canon.a' } }, D).errors.join()),
    'two headings named with the same id → error');
  ok(/no id/.test(V.applyCanon(null, [{ section: 'a', text: '1' }], { a: { en: 'no id' } }, D).errors.join()), 'meta entry without an id → error; null prev refs tolerated');
  const prevW = mk('dawn.canon.a', 'a', '舊文。', { withdrawn: '2026-12-01', corrections: [{ date: '2026-12-01', kind: 'withdrawn', old: '舊文。', note: 'n' }] });
  const back = V.applyCanon([prevW], [{ section: 'a', text: '新文。' }], { a: { id: 'dawn.canon.a' } }, D);
  const ra = back.refs[0];
  ok(!ra.withdrawn && ra.value === '新文。' && ra.taken === D && ra.corrections.map(c => c.kind).join() === 'withdrawn,restored,changed',
    'section back with new text → restored then changed, value = new text');
  ok(back.changes.join() === 'restored dawn.canon.a,changed dawn.canon.a', 'restored + changed both reported');
  ok(prevW.withdrawn === '2026-12-01' && prevW.corrections.length === 1, 'applyCanon never mutates the previous registry');
  const stillGone = V.applyCanon([prevW], [{ section: 'b', text: 'b' }], { b: { id: 'dawn.canon.b' } }, D);
  const g = stillGone.refs.find(r => r.id === 'dawn.canon.a');
  ok(g.withdrawn === '2026-12-01' && g.corrections.length === 1 && stillGone.changes.join() === 'new dawn.canon.b', 'already-withdrawn ref stays as it was (no second withdrawn correction)');
  const noGloss = V.applyCanon([mk('dawn.canon.a', 'a', '一。', { gloss: { en: 'one', of: V.fingerprint('一。') } })], [{ section: 'a', text: '一。' }], { a: { id: 'dawn.canon.a' } }, D);
  ok(!noGloss.refs[0].gloss, 'gloss removed from sections.json → no longer served');
  ok(V.applyCanon([], [{ section: 'a', text: '1' }], { a: { id: 'dawn.canon.a', en: 'A en' } }, D).refs[0].title.en === 'A en', 'en title comes from sections.json');

  // --- build-refs.js: rendering and build guards --------------------------------------------
  ok((() => { try { B.build({ canonHtml: '<h2>a</h2><p>1</p>', registry: { refs: [] }, meta: { sections: { a: { id: 'dawn.canon.a' } } }, html: '<html>no markers</html>', date: D }); return false; } catch (e) { return /no card markers/.test(e.message); } })(),
    'page without generated-block markers → loud error, not a silent no-op');
  const nb = B.build({ canonHtml: '<h2>a</h2><p>1</p>', registry: { refs: [], updated: '2026-01-01' }, meta: { sections: { a: { id: 'dawn.canon.a' } } }, html: null, date: D });
  ok(nb.errors.length === 0 && nb.html === null && nb.registry.updated === D, 'build without a page: registry only, updated moves on a change');
  const same = B.build({ canonHtml: '<h2>a</h2><p>1</p>', registry: nb.registry, meta: { sections: { a: { id: 'dawn.canon.a' } } }, html: null, date: '2026-12-08' });
  ok(same.registry.updated === D, 'no canon change → registry updated date unchanged');
  const page = '<x>' + B.MARK.card[0] + 'old' + B.MARK.card[1] + B.MARK.list[0] + 'old' + B.MARK.list[1] + '</x>';
  const fb = B.build({ canonHtml: '<h2>a</h2><p>1</p>', registry: { refs: [] }, meta: { sections: { a: { id: 'dawn.canon.a' } } }, html: page, date: D });
  ok(/data-ref-id="dawn\.canon\.a"/.test(fb.html), 'default ref absent → card falls back to the first ref');
  const card = B.renderCard(mk('dawn.canon.x', 'X', '<img src=x onerror=alert(1)>'));
  ok(card.indexOf('<img') === -1 && card.indexOf('&lt;img') !== -1, 'renderCard escapes the canon value');
  const list = B.renderList([mk('dawn.canon.a', 'a', '1'), Object.assign(mk('dawn.canon.b', 'b', '2', { corrections: [{}, {}] }), { title: { en: 'B en', zh: 'b' } })]);
  ok(!/ref-en/.test(list.split('\n')[1]) && /<span class="ref-en" lang="en">B en<\/span>/.test(list), 'list shows the en title only when it differs from zh');
  ok(/2 corrections<\/span>/.test(list), 'list pluralises corrections');

  // --- claim check limits ---------------------------------------------------------------------
  const zero = mk('dawn.canon.zero', 'Zero', '零。');
  const many = { updated: D, refs: ['alpha', 'bravo', 'charlie', 'delta', 'echo'].map(n =>
    mk('dawn.canon.' + n, n, 'harbour lantern festival orchard meadow ' + n + '。')).concat([zero]) };
  const mh = V.claimCheck(many, 'harbour lantern festival orchard meadow');
  ok(mh.state === 'found' && mh.hits.length === 3, 'at most 3 hits returned (' + mh.hits.length + ')');
  ok(mh.hits.map(h => h.id).join() === 'dawn.canon.alpha,dawn.canon.bravo,dawn.canon.charlie', 'equal scores tie-break by id (deterministic order)');
  ok(V.claimCheck(many, 'x'.repeat(V.CLAIM_MAX)).state !== 'too-long', 'exactly CLAIM_MAX characters is accepted');
  ok(V.claimCheck(many, null).state === 'empty' && V.claimCheck(many, undefined).state === 'empty', 'null / undefined claim → empty');
  ok(V.claimCheck(null, 'harbour lantern').state === 'none', 'no registry → none, never a throw');
  ok(V.claimCheck({ refs: [bad({ label: 'official', value: 'harbour lantern festival' })] }, 'harbour lantern festival').state === 'none', 'an invalid ref is never an answer');
  ok(V.claimTerms('ＧＡＴＥ gates stories class bus').terms.map(t => t.term).join() === 'gate,gate,story,class,bus', 'terms: NFKC full-width, plural stems, ss/us endings kept');
  ok(V.claimTerms('係唔嘅').terms.length === 0, 'function-character-only Chinese pairs are no terms');
  ok(V.claimTerms("Hector's is ox").terms.map(t => t.term).join() === 'hector', "possessive 's dropped; words under 3 letters ignored");
  const long = 'q'.repeat(120);
  const t = new URL(V.seedIssueUrl(V.ingestSeed(many, V.claimCheck(many, long), D))).searchParams.get('title');
  ok(t === '[ingest seed] ' + long.slice(0, 79) + '…', 'issue title truncated to 80 characters with …');

  // --- answer.js / HTTP / MCP seams ---------------------------------------------------------------
  const fx = { updated: D, refs: [mk('dawn.canon.open-school', 'Open School', '一間俾所有人嘅學校：完全免費、冇廣告、唔抽水。')] };
  const pageOK = '<main><h2>Open School</h2>\n<p>' + fx.refs[0].value + '</p></main>';
  const env = (opts) => Object.assign({ ASSETS: { fetch: () => Promise.resolve(new Response(JSON.stringify(fx))) } }, opts || {});
  const canon = (txt) => () => Promise.resolve({ ok: true, text: () => Promise.resolve(txt) });
  const req = (url, init) => new Request('https://ov.test' + url, init);
  const rpcBody = (b) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const getRegOK = () => Promise.resolve(fx);
  const one = (msg, getReg) => A.mcpOne(msg, getReg || getRegOK, { fetch: canon(pageOK), date: D });
  const CLAIM = '學校係完全免費、冇廣告';
  let calls = 0;

  return Promise.all([
    A.check(fx, CLAIM, { fetch: () => { calls++; return Promise.resolve({ ok: false, status: 503 }); } }).then(a =>
      ok(a.state === 'found' && a.hits.every(h => h.live.state === 'unreachable') && calls === 1, 'API: canon HTTP error → unreachable, read once')),
    A.check(fx, CLAIM, {}).then(a => ok(a.hits[0].live.state === 'skipped', 'API: no fetch given → live skipped, stated')),
    A.check(fx, CLAIM, { date: '2030-01-01' }).then(a => ok(a.checked === '2030-01-01' && a.cite === V.claimUrl(a.claim), 'API: checked date and claim cite URL')),
    A.check(fx, 'What is the capital of France?', { date: D }).then(a => ok(a.state === 'none' && Array.isArray(a.terms) && a.seed.checked === D, 'API none: terms listed, seed dated')),
    A.ref(fx, '  dawn.canon.open-school  ', { live: false }).then(r => ok(r.state === 'found' && r.live.state === 'skipped' && r.cite === V.citeUrl('dawn.canon.open-school'), 'API ref: id trimmed; live=false → skipped')),
    A.ref(fx, null).then(r => ok(r.state === 'none' && r.ref === null, 'API ref: null id → none')),
    A.ref({ refs: [bad({ label: 'official', id: 'dawn.canon.badref' })] }, 'dawn.canon.badref').then(r => ok(r.state === 'none', 'API ref: an invalid ref is never served')),
    A.ref(fx, 'dawn.canon.open-school', { fetch: canon('<main>gone</main>') }).then(r => ok(r.live.state === 'missing' && !('canonNow' in r.live), 'API ref: section gone → live missing')),
    A.ref({ refs: [mk('dawn.canon.g', 'G', '一。', { gloss: { en: 'one', of: V.fingerprint('一。') } })] }, 'dawn.canon.g', { live: false }).then(r =>
      ok(r.ref.gloss && r.ref.gloss.en === 'one' && !('withdrawn' in r.ref), 'API ref: gloss carried, no withdrawn field when active')),

    // MCP core
    one(null).then(r => ok(r.error.code === -32600 && r.id === null, 'MCP: non-object message → -32600, id null')),
    one({ jsonrpc: '1.0', id: 9, method: 'ping' }).then(r => ok(r.error.code === -32600 && r.id === 9, 'MCP: wrong jsonrpc version → -32600, keeps id')),
    one({ jsonrpc: '2.0', id: 9, method: 5 }).then(r => ok(r.error.code === -32600, 'MCP: non-string method → -32600')),
    one({ jsonrpc: '2.0', id: 'p', method: 'ping' }).then(r => ok(r.id === 'p' && JSON.stringify(r.result) === '{}', 'MCP ping → {} with string id kept')),
    one({ jsonrpc: '2.0', id: 1, method: 'initialize' }).then(r => ok(r.result.protocolVersion === A.PROTOCOLS[0], 'MCP initialize without params → latest version')),
    one({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_claim', arguments: { claim: CLAIM } } }, () => Promise.reject(new Error('down'))).then(r =>
      ok(r.result.isError === true && /registry unreachable: down/.test(r.result.content[0].text), 'MCP tools/call, registry down → isError result, says unreachable')),
    one({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_claim', arguments: { claim: '' } } }).then(r =>
      ok(r.result.isError === true && r.result.structuredContent.state === 'empty', 'MCP check_claim empty → isError')),
    one({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_claim', arguments: { claim: 'What is the capital of France?' } } }).then(r =>
      ok(r.result.isError === false && r.result.structuredContent.state === 'none', 'MCP check_claim 未有收錄 → not an error (an honest answer)')),
    one({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_claim', arguments: { claim: CLAIM, live: false } } }).then(r =>
      ok(r.result.structuredContent.hits[0].live.state === 'skipped', 'MCP check_claim live:false → skipped')),
    one({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_reference', arguments: { id: 'dawn.canon.nope' } } }).then(r =>
      ok(r.result.isError === false && r.result.structuredContent.state === 'none', 'MCP get_reference unknown → none, not an error')),
    one({ jsonrpc: '2.0', id: 1, method: 'tools/call' }).then(r => ok(r.error && r.error.code === -32602, 'MCP tools/call with no params → -32602')),

    // HTTP
    A.handle('mcp', req('/mcp', rpcBody([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }])), env())
      .then(r => r.json().then(j => ok(r.status === 200 && Array.isArray(j) && j.map(x => x.id).join() === '1,2', 'MCP batch → array of responses, notifications dropped'))),
    A.handle('mcp', req('/mcp', rpcBody([{ jsonrpc: '2.0', method: 'notifications/initialized' }])), env())
      .then(r => ok(r.status === 202, 'MCP batch of notifications only → 202')),
    A.handle('mcp', req('/mcp', { method: 'GET' }), env()).then(r => ok(r.headers.get('access-control-allow-origin') === '*', 'MCP 405 still carries CORS')),
    A.handle('check', req('/api/check?claim=x', { method: 'POST', body: 'x' }), env()).then(r => r.json().then(j => ok(r.status === 405 && j.error === 'GET only', 'HTTP POST /api/check → 405 GET only'))),
    A.handle('check', req('/api/check?claim=' + encodeURIComponent(CLAIM) + '&live=0'), env(), canon(pageOK)).then(r => r.json().then(j =>
      ok(r.status === 200 && j.hits[0].live.state === 'skipped' && r.headers.get('x-openvehicle-version') === null, 'HTTP live=0 → skipped; no version header without a commit sha'))),
    A.handle('ref', req('/api/ref?id=dawn.canon.open-school&live=0'), env()).then(r => r.json().then(j => ok(r.status === 200 && j.live.state === 'skipped', 'HTTP /api/ref live=0 → skipped'))),
    A.handle('ref', req('/api/ref?id=dawn.canon.open-school'), env(), canon(pageOK.replace('完全免費', '收費'))).then(r => r.json().then(j =>
      ok(j.live.state === 'changed' && /收費/.test(j.live.canonNow), 'HTTP /api/ref canon changed → changed + canon\'s new text'))),
    A.handle('ref', req('/api/ref'), env()).then(r => ok(r.status === 404, 'HTTP /api/ref without id → 404')),
    A.handle('ref', req('/api/ref?id=x'), { ASSETS: { fetch: () => Promise.resolve(new Response('not json')) } }).then(r =>
      r.json().then(j => ok(r.status === 503 && j.state === 'unreachable', 'HTTP registry not JSON → 503 unreachable'))),
    A.handle('check', req('/api/check?claim=x', { method: 'HEAD' }), env()).then(r => ok(r.status === 200, 'HTTP HEAD /api/check allowed')),
  ]);
};
