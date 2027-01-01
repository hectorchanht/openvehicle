// Publishing-allowlist tests (coverage burn 2026-12-28): functions/_middleware.js, _routes.json and
// dawn-publish.json decide which repo files the public site serves. Cloudflare Pages uploads the whole
// repo, so a hole here serves tests, workflows and notes to anyone, and a missing entry 404s a site file.
// The real middleware is loaded the way Pages bundles it (JSON imports) and driven through its real
// chain: publish → rate limit → endpoint or static file. Offline.
// Run through test.js (`node test.js`); exported as (ok) => Promise so it shares the counters.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

module.exports = async function publishTests(ok) {
  const routes = JSON.parse(read('_routes.json')), config = JSON.parse(read('dawn-publish.json'));
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: __dirname, encoding: 'utf8' }).split('\0').filter(Boolean);
  const fileOf = (p) => p === '/' ? 'index.html' : files.includes(p.slice(1)) ? p.slice(1) : p.slice(1) + '.html';

  // Node needs `with { type: 'json' }` where the Pages bundler does not; nothing else is changed.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-publish-'));
  let MW;
  try {
    fs.mkdirSync(path.join(tmp, 'functions'));
    for (const f of ['_routes.json', 'dawn-publish.json', 'ratelimit.js']) fs.copyFileSync(path.join(__dirname, f), path.join(tmp, f));
    fs.writeFileSync(path.join(tmp, 'functions', '_middleware.mjs'), read('functions/_middleware.js').replace(/^(import \w+ from '[^']+\.json');$/gm, "$1 with { type: 'json' };"));
    MW = await import(pathToFileURL(path.join(tmp, 'functions', '_middleware.mjs')).href);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  ok(Array.isArray(MW.onRequest) && MW.onRequest[0] === MW.publish && MW.onRequest.length === 2, 'publish: the allowlist runs first, then the rate limit');

  // --- the allowlist itself ------------------------------------------------------------------------
  ok(routes.version === 1 && routes.include.join() === '/*', 'publish: _routes.json sends every path not excluded through the middleware');
  ok(routes.include.length + routes.exclude.length <= 100 && routes.exclude.every(r => r.length <= 100), 'publish: _routes.json stays inside Cloudflare\'s limits (100 rules, 100 characters each)');
  const dead = routes.exclude.filter(r => r.endsWith('*') || !files.includes(fileOf(r)));
  ok(dead.length === 0, 'publish: every allowlist entry is one real file, no wildcard' + (dead.length ? ': ' + dead.join(', ') : ''));
  // Spelled out here on purpose: publishing one more file has to be a decision, not a side effect.
  const PUBLIC = ['404.html', 'apple-touch-icon.png', 'dawn-chrome.json', 'favicon-32.png', 'favicon.ico', 'favicon.svg', 'icon-192-maskable.png', 'icon-192.png',
    'icon-512-maskable.png', 'icon-512.png', 'index.html', 'llms.txt', 'og.png', 'refs.json', 'sections.json', 'site.webmanifest', 'sw.js', 'vehicle.js'];
  const open = files.filter(f => MW.isPublic('/' + f));
  ok(open.join() === PUBLIC.join(), 'publish: of all ' + files.length + ' repo files exactly the ' + PUBLIC.length + ' site files are public' + (open.join() === PUBLIC.join() ? '' : ': ' + open.join(', ')));
  // What the site asks a browser or an AI to load must be on it.
  const site = ['index.html', '404.html', 'llms.txt', 'site.webmanifest'].map(read).join('\n');
  const asked = new Set();
  for (const m of site.matchAll(/(?:\b(?:href|src)="|"src":"|fetch\("|https:\/\/openvehicle\.dawnstudio\.app)(\/[\w./-]*)/g)) if (!m[1].startsWith('//')) asked.add(m[1]);
  const served = (p) => MW.isPublic(p) || p === '/mcp' || p.startsWith('/api/');
  const missing = [...asked].filter(p => !served(p));
  ok(asked.has('/vehicle.js') && asked.has('/refs.json') && asked.has('/icon-512-maskable.png') && asked.has('/og.png') && asked.has('/mcp'), 'publish: the scan sees the site\'s own links (' + asked.size + ' paths)');
  ok(missing.length === 0, 'publish: every path the page, 404, llms.txt and manifest point at is served' + (missing.length ? ', not: ' + missing.join(', ') : ''));

  // --- spellings -----------------------------------------------------------------------------------
  ok(['/index.html', '/index', '/404.html', '/404/', '/vehicle.js/'].every(MW.isPublic), 'publish: spellings Pages redirects to a public path pass (/index.html, /404/, …)');
  const near = ['/REFS.json', '/refs.jso', '/refs.json.bak', '/%72efs.json', '//refs.json', '/x/refs.json', '/refs.json/x', '/test', '/test.js/', '/.git/config', '/functions/', '/docs/index', '/docs/index.html'];
  const slipped = near.filter(MW.isPublic);
  ok(slipped.length === 0, 'publish: near-misses of a public path stay private' + (slipped.length ? ': ' + slipped.join(', ') : ''));

  // --- the real chain --------------------------------------------------------------------------------
  // A Pages stand-in that would serve ANY repo file, so only the middleware keeps one private.
  const assets = [];
  const asset = (p) => { assets.push(p); const f = fileOf(p); return files.includes(f) ? new Response('FILE ' + f, { headers: { 'content-type': 'text/plain' } }) : new Response('none', { status: 404 }); };
  const mods = { '/api/check': 'functions/api/check.js', '/api/ref': 'functions/api/ref.js', '/mcp': 'functions/mcp.js' };
  const fns = {};
  for (const k of Object.keys(mods)) fns[k] = (await import(pathToFileURL(path.join(__dirname, mods[k])).href)).onRequest;
  const env = { ASSETS: { fetch: async (u) => { const p = new URL(u.url || u).pathname; return p === '/refs.json' ? new Response(read('refs.json')) : asset(p); } } };
  let ip = 0;
  const go = async (p, init, who) => {
    const request = new Request('https://ov.test' + p, Object.assign({ headers: { 'cf-connecting-ip': who || 'p' + (++ip) } }, init));
    const url = new URL(request.url);
    const chain = MW.onRequest.concat(fns[url.pathname] || (async () => asset(url.pathname)));
    const at = (i) => chain[i]({ request, env, next: async () => at(i + 1) });
    assets.length = 0;
    const r = await at(0);
    return { r, status: r.status, body: await r.text(), assets: assets.slice() };
  };

  const secret = files.filter(f => !PUBLIC.includes(f)), leaks = [];
  for (const f of secret) { const x = await go('/' + f); if (x.status !== 404 || x.body !== 'FILE 404.html' || x.assets.join() !== '/404') leaks.push(f); }
  ok(secret.length > 20 && secret.includes('.github/workflows/test.yml') && leaks.length === 0, 'publish: each of the ' + secret.length + ' repo-only files answers 404 with the site\'s 404 page, the file itself is never read' + (leaks.length ? ': ' + leaks.join(', ') : ''));
  let x = await go('/test.js?x=/refs.json');
  ok(x.status === 404 && x.r.headers.get('cache-control') === 'no-store' && /^text\/html/.test(x.r.headers.get('content-type')) && x.r.headers.get('x-content-type-options') === 'nosniff', 'publish: a private path is a no-store HTML 404, a query string does not open it');
  x = await go('/test.js', { method: 'HEAD' });
  ok(x.status === 404 && x.body === '', 'publish: HEAD on a private path → 404 with no body');
  x = await go('/README.md', { method: 'POST', body: 'x' });
  ok(x.status === 404 && x.body === 'FILE 404.html', 'publish: another method does not open a private path');
  x = await go('/api/../test.js');
  const y = await go('/api/%2e%2e/test.js');
  ok(x.status === 404 && y.status === 404 && x.body === 'FILE 404.html' && y.body === 'FILE 404.html', 'publish: /api/../ (plain or %2e) does not reach a private file');
  x = await go('/index.html');
  ok(x.status === 200 && x.body === 'FILE index.html', 'publish: a public spelling goes through to Pages');
  const down = { request: new Request('https://ov.test/test.js'), env: { ASSETS: { fetch: async () => { throw new Error('assets down'); } } }, next: async () => { throw new Error('next() was called'); } };
  ok(await MW.publish(down).then(() => false, e => e.message === 'assets down'), 'publish: 404 page unreadable → an error, never a fall-through to the private file');

  // --- endpoints stay reachable, and stay limited -------------------------------------------------------
  const claim = '/api/check?live=0&claim=' + encodeURIComponent('學校係完全免費、冇廣告');
  x = await go(claim);
  ok(x.status === 200 && JSON.parse(x.body).state === 'found', 'publish: /api/check answers through the whole chain');
  x = await go('/api/ref?live=0&id=dawn.canon.gate-ratchet');
  ok(x.status === 200 && JSON.parse(x.body).id === 'dawn.canon.gate-ratchet', 'publish: /api/ref answers through the whole chain');
  x = await go('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': 'mcp' }, body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'ping' }) });
  ok(x.status === 200 && JSON.parse(x.body).id === 7, 'publish: /mcp answers through the whole chain');
  ok(!config.functions.some(r => r === '/*' || r === '/api*') && ['/apix', '/mcpx', '/mcp/x'].every(p => !MW.isPublic(p) && !config.functions.some(r => r.endsWith('*') ? p.startsWith(r.slice(0, -1)) : p === r)), 'publish: the function rules cover the endpoints only, not look-alike paths');
  const st = [];
  for (let i = 0; i < 61; i++) st.push((await go(claim, {}, 'one-client')).status);
  ok(st.slice(0, 60).every(s => s === 200) && st[60] === 429, 'publish: behind the allowlist the rate limit still holds (61st request → 429)');
};
