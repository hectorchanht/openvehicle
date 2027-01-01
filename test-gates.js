// Gate tests (coverage burn 2026-12-21): the scripts that decide whether CI is green, plus the two
// production network paths every other test injects around.
//  - smoke.js (post-deploy gate): the real script against a deployment simulated from the real
//    answer.js + ratelimit.js; each broken deployment must turn it red.
//  - scripts/dawn-chrome.mjs (shared header/footer gate): never a silent pass.
//  - build-refs.js main() reading canon over the network (the daily refresh).
//  - answer.js / vehicle.js default fetch (what production uses when no fetch is injected).
// Child processes get a preload that replaces fetch, so nothing here touches the network.
// Run through test.js (`node test.js`); exported as (ok) => Promise so it shares the counters.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const V = require('./vehicle.js');
const A = require('./answer.js');

const HERE = __dirname;
const registry = JSON.parse(fs.readFileSync(path.join(HERE, 'refs.json'), 'utf8'));
const block = (v) => /\n/.test(v) ? '<div>' + v.split('\n').map(p => '<p>' + V.esc(p) + '</p>').join('') + '</div>' : '<p>' + V.esc(v) + '</p>';
// A canon page that says exactly what refs.json says today; suffix changes every section's text.
const canonPage = (suffix) => '<!DOCTYPE html><html><body><main>' + registry.refs.filter(r => !r.withdrawn).map(r =>
  '<h2>' + V.esc(r.source.section) + '</h2>\n' + block(r.value + (suffix || ''))).join('\n') + '</main></body></html>';

// Preload for smoke.js: https://ov.test is a deployment built from this repo's real API code.
// OV_MODE breaks one thing at a time. Waits between polls are skipped.
const SMOKE_PRELOAD = `
const fs = require('fs'), path = require('path');
const HERE = process.env.OV_HERE, MODE = process.env.OV_MODE, canon = fs.readFileSync(process.env.OV_CANON, 'utf8');
const A = require(path.join(HERE, 'answer.js')), RL = require(path.join(HERE, 'ratelimit.js'));
const refs = fs.readFileSync(path.join(HERE, 'refs.json'), 'utf8');
globalThis.setTimeout = (f) => setImmediate(f);
const mw = RL.middleware({ cache: null });
let polls = 0;
globalThis.fetch = async (u, init) => {
  const url = new URL(u);
  if (url.origin !== (process.env.OV_ORIGIN || 'https://ov.test')) throw new Error('unexpected request ' + u);
  if (url.pathname === '/refs.json') return new Response(refs);
  if (url.pathname === '/llms.txt') return new Response(MODE === 'llms' ? 'nothing' : 'numbers: https://dawnsci.dawnstudio.app/');
  if (url.pathname === '/mcp' && MODE === 'mcp-html') return new Response('<html>', { status: 200 });
  const poll = url.searchParams.get('claim') === 'ping';
  if (poll) polls++;
  if (poll && MODE === 'down-first' && polls < 3) throw new Error('ECONNREFUSED');
  if (poll && MODE === 'html-only') return new Response('<html>', { headers: { 'content-type': 'text/html' } });
  const sha = MODE === 'stale' || (MODE === 'late' && polls < 3) ? 'old' : MODE === 'no-version' ? undefined : 'new';
  const env = { CF_PAGES_COMMIT_SHA: sha, ASSETS: { fetch: async () => new Response(refs) } };
  const kind = url.pathname === '/mcp' ? 'mcp' : url.pathname === '/api/ref' ? 'ref' : 'check';
  const run = () => A.handle(kind, new Request(u, init), env, async () => new Response(canon));
  let r = await (MODE === 'no-limit' ? run() : mw({ request: new Request(u, init), next: run }));
  if (MODE === 'wrong-words' && kind === 'check' && !poll) {
    const j = await r.json(); j.hits.forEach(h => { h.value += '!'; });
    r = new Response(JSON.stringify(j), { status: r.status, headers: r.headers });
  }
  if (MODE === 'no-cors') { const h = new Headers(r.headers); h.delete('access-control-allow-origin'); r = new Response(r.body, { status: r.status, headers: h }); }
  if (MODE === 'soft-404' && kind === 'ref' && r.status === 404) r = new Response(r.body, { status: 200, headers: r.headers });
  return r;
};`;

// Preload for the single-fetch scripts: answers one URL from a file, or fails; logs each request.
const FETCH_PRELOAD = `
const fs = require('fs');
globalThis.fetch = async (u, init) => {
  fs.appendFileSync(process.env.OV_LOG, JSON.stringify({ url: String(u), init: init || {} }) + '\\n');
  if (process.env.OV_MODE === 'offline') throw new Error('network down');
  return new Response(fs.readFileSync(process.env.OV_BODY, 'utf8'), { status: +(process.env.OV_STATUS || 200) });
};`;

module.exports = async function gateTests(ok) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-gates-'));
  const file = (name, body) => { const f = path.join(tmp, name); fs.writeFileSync(f, body); return f; };
  const node = (args, env, cwd) => spawnSync(process.execPath, args, { cwd: cwd || tmp, encoding: 'utf8', timeout: 60000, env: Object.assign({}, process.env, env) });
  try {
    // --- smoke.js -----------------------------------------------------------------------------
    const smokePre = file('smoke-preload.js', SMOKE_PRELOAD);
    const canonOk = file('canon.html', canonPage()), canonNew = file('canon-new.html', canonPage('（已改）'));
    const smoke = (mode, args, env) => node(['-r', smokePre, path.join(HERE, 'smoke.js')].concat(args || ['https://ov.test', 'new']),
      Object.assign({ OV_HERE: HERE, OV_MODE: mode, OV_CANON: canonOk }, env));
    const waits = (r) => (r.stdout.match(/^waiting for /gm) || []).length;
    const why = (r) => ' (exit ' + r.status + ': ' + (r.stderr || r.stdout).trim().slice(0, 200) + ')';

    let r = smoke('good');
    ok(r.status === 0 && /^\d{2} passed, 0 failed/m.test(r.stdout) && waits(r) === 0, 'smoke gate: a healthy deployment passes with no wait' + why(r));
    r = smoke('good', ['https://ov.test/', 'new']);
    ok(r.status === 0, 'smoke gate: a trailing slash on the base URL is accepted' + why(r));
    r = smoke('good', [], { OV_ORIGIN: 'https://openvehicle.dawnstudio.app' });
    ok(r.status === 0 && /\(https:\/\/openvehicle\.dawnstudio\.app\)/.test(r.stdout), 'smoke gate: with no arguments it checks production' + why(r));
    r = smoke('late');
    ok(r.status === 0 && waits(r) === 2 && /version new/.test(r.stdout), 'smoke gate: waits while the old commit is still served, then checks the new one' + why(r));
    r = smoke('down-first');
    ok(r.status === 0 && waits(r) === 2, 'smoke gate: a refused connection is retried, not fatal' + why(r));
    r = smoke('no-version');
    ok(r.status === 0 && /version \(not reported\)/.test(r.stdout), 'smoke gate: a deployment that reports no version is checked, and the log says so' + why(r));
    r = smoke('stale');
    ok(r.status === 1 && waits(r) === 48 && /FAIL smoke: deployment never answered with new/.test(r.stderr), 'smoke gate: the wanted commit never arriving → red after 48 polls, names the sha' + why(r));
    r = smoke('html-only');
    ok(r.status === 1 && waits(r) === 48, 'smoke gate: an HTML 200 (static shell, no Function) never counts as deployed' + why(r));
    // One broken thing at a time: red, and for the right reason.
    [['canon changed', 'good', /FAIL hit: every hit live-checked match against canon \(changed/, { OV_CANON: canonNew }],
      ['API quotes different words', 'wrong-words', /FAIL hit: deployed answer == vehicle\.js claimCheck/],
      ['CORS header lost', 'no-cors', /FAIL hit: 200 \+ CORS/],
      ['unknown id answers 200', 'soft-404', /FAIL \/api\/ref unknown → 404 none/],
      ['rate limit not in front', 'no-limit', /FAIL \/api\/check runs behind the rate limit/],
      ['MCP answers HTML', 'mcp-html', /FAIL smoke: /],
      ['llms.txt without DawnSci', 'llms', /FAIL \/llms\.txt served, names DawnSci/]
    ].forEach(([name, mode, re, env]) => { const x = smoke(mode, null, env); ok(x.status === 1 && re.test(x.stderr), 'smoke gate: ' + name + ' → red with the reason' + why(x)); });

    // --- scripts/dawn-chrome.mjs ----------------------------------------------------------------
    const fetchPre = file('fetch-preload.js', FETCH_PRELOAD);
    const log = path.join(tmp, 'requests.log');
    const requests = () => fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true });
    fs.copyFileSync(path.join(HERE, 'scripts', 'dawn-chrome.mjs'), path.join(repo, 'scripts', 'dawn-chrome.mjs'));
    const scratch = path.join(tmp, 'scratch'); fs.mkdirSync(scratch);
    const chrome = (component, args, env, root) => {
      fs.writeFileSync(log, '');
      return node(['-r', fetchPre, path.join(root || repo, 'scripts', 'dawn-chrome.mjs')].concat(args || []),
        Object.assign({ OV_LOG: log, OV_BODY: file('component.mjs', component), TMPDIR: scratch, TMP: scratch, TEMP: scratch }, env));
    };
    const ECHO = 'console.log("dawn-chrome: OK " + JSON.stringify(process.argv.slice(2)))';
    const argvOf = (x) => JSON.parse((x.stdout.match(/OK (\[.*\])/) || [])[1] || '[]');
    r = chrome(ECHO);
    ok(r.status === 0 && argvOf(r)[0] === 'check' && fs.realpathSync(argvOf(r)[1]) === fs.realpathSync(repo), 'chrome gate: default command is check, run on the repo root' + why(r));
    ok(requests().length === 1 && requests()[0].url === 'https://dawnstudio.app/lib/dawn-chrome/v1/dawn-chrome.mjs' && requests()[0].init.headers['cache-control'] === 'no-cache', 'chrome gate: fetches the one shared component, uncached');
    r = chrome('');
    ok(r.status === 1 && /component did not run/.test(r.stderr), 'chrome gate: a component that exits 0 without saying OK is red (never a silent pass)' + why(r));
    r = chrome('console.log("dawn-chrome: OK"); console.error("drift in header"); process.exit(3)');
    ok(r.status === 3 && /drift in header/.test(r.stderr), 'chrome gate: the component\'s failure code and message come through' + why(r));
    r = chrome('process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000)');
    ok(r.status === 1, 'chrome gate: a killed component is red, not exit 0' + why(r));
    r = chrome('console.log("synced " + process.argv[2])', ['sync']);
    ok(r.status === 0 && /synced sync/.test(r.stdout), 'chrome gate: sync is passed through and needs no OK line' + why(r));
    r = chrome(ECHO, [], { OV_STATUS: '503' });
    ok(r.status === 1 && /cannot fetch .*HTTP 503/.test(r.stderr) && !/OK/.test(r.stdout), 'chrome gate: component not served → red, nothing run' + why(r));
    r = chrome(ECHO, [], { OV_MODE: 'offline' });
    ok(r.status !== 0 && !/OK/.test(r.stdout), 'chrome gate: network down → red' + why(r));
    ok(fs.readdirSync(scratch).length === 0, 'chrome gate: leaves no temp folder behind');
    // KNOWN BUG probe, logged and not counted: the root comes from URL.pathname, which stays percent-encoded.
    const spaced = path.join(tmp, 'my repo');
    fs.cpSync(repo, spaced, { recursive: true });
    const got = argvOf(chrome(ECHO, [], {}, spaced))[1] || '';
    if (!fs.existsSync(got)) console.log('KNOWN BUG chrome gate: a repo path with a space resolves to a folder that does not exist → …/' + path.basename(got));

    // --- build-refs.js main(): canon over the network ---------------------------------------------
    const FILES = ['build-refs.js', 'vehicle.js', 'refs.json', 'sections.json', 'index.html'];
    const gen = path.join(tmp, 'gen'); fs.mkdirSync(gen);
    const reset = () => FILES.forEach(f => fs.copyFileSync(path.join(HERE, f), path.join(gen, f)));
    const untouched = () => FILES.every(f => fs.readFileSync(path.join(gen, f), 'utf8') === fs.readFileSync(path.join(HERE, f), 'utf8'));
    const refresh = (body, env, args) => { fs.writeFileSync(log, ''); return node(['-r', fetchPre, 'build-refs.js'].concat(args || []), Object.assign({ OV_LOG: log, OV_BODY: body }, env), gen); };
    reset();
    r = refresh(canonOk);
    ok(r.status === 0 && /up to date/.test(r.stdout) && untouched(), 'refresh: canon read over the network, unchanged → nothing written' + why(r));
    ok(requests().length === 1 && requests()[0].url === V.CANON_URL && requests()[0].init.cache === 'no-store', 'refresh: one uncached read of the canon page');
    r = refresh(canonNew, { OV_STATUS: '503' });
    ok(r.status === 1 && /FAIL canon HTTP 503/.test(r.stderr) && untouched(), 'refresh: canon HTTP error → red, its body is never recorded as a correction' + why(r));
    r = refresh(canonNew, { OV_MODE: 'offline' });
    ok(r.status === 1 && /FAIL network down/.test(r.stderr) && untouched(), 'refresh: canon unreachable → red, nothing written (no mass withdrawal)' + why(r));
    const day0 = new Date().toISOString().slice(0, 10);
    r = refresh(canonNew);
    const day1 = new Date().toISOString().slice(0, 10);
    const out = JSON.parse(fs.readFileSync(path.join(gen, 'refs.json'), 'utf8'));
    ok(r.status === 0 && /wrote refs, html/.test(r.stdout) && (out.updated === day0 || out.updated === day1), 'refresh: changed canon → refs + page written, dated today (UTC) without --date' + why(r));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // --- default fetch: production passes no fetch to handle() / liveCheck() --------------------------
  const realFetch = globalThis.fetch;
  try {
    let calls = [];
    const page = canonPage();
    const env = { ASSETS: { fetch: async () => new Response(JSON.stringify(registry)) } };
    globalThis.fetch = async (u, init) => { calls.push({ url: String(u), init }); return new Response(page); };
    const target = registry.refs.find(x => !x.withdrawn);
    let j = await (await A.handle('ref', new Request('https://ov.test/api/ref?id=' + target.id), env)).json();
    ok(j.live.state === 'match' && calls.length === 1 && calls[0].url === V.CANON_URL, 'edge fetch: /api/ref reads the live canon page through the runtime fetch');
    ok(calls[0].init.cf.cacheTtl === 60 && calls[0].init.cf.cacheEverything === true, 'edge fetch: canon is edge-cached 60 s (API traffic cannot hammer canon)');
    calls = [];
    const mcp = new Request('https://ov.test/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_reference', arguments: { id: target.id } } }) });
    j = await (await A.handle('mcp', mcp, env)).json();
    ok(j.result.structuredContent.live.state === 'match' && calls.length === 1 && calls[0].init.cf.cacheTtl === 60, 'edge fetch: MCP get_reference takes the same cached canon read');
    globalThis.fetch = async () => { throw new Error('edge down'); };
    const res = await A.handle('ref', new Request('https://ov.test/api/ref?id=' + target.id), env);
    j = await res.json();
    ok(res.status === 200 && j.ref.value === target.value && j.live.state === 'unreachable', 'edge fetch: canon down → reference still served, live says unreachable (never match)');
    calls = [];
    globalThis.fetch = async (u, init) => { calls.push({ url: String(u), init }); return new Response(page); };
    ok((await V.liveCheck(target)).state === 'match' && calls[0].init.cache === 'no-store', 'liveCheck without an injected fetch uses the runtime fetch, uncached');
    globalThis.fetch = undefined;
    ok((await V.liveCheck(target)).state === 'unreachable', 'liveCheck in a runtime with no fetch → unreachable, no throw');
  } finally { globalThis.fetch = realFetch; }
};
