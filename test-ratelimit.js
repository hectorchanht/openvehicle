// Rate-limit edge tests (coverage burn 2026-12-14): ratelimit.js branches test.js's endpoint walk
// does not reach — client key fallbacks, the shared count lowering x-ratelimit-remaining, a failing
// cache write, immutable response headers, the key-store sweep vs fail-open clear, custom limits,
// and the shared-count store itself. Offline, fixtures only.
// Run through test.js (`node test.js`); exported as (ok) => Promise so it shares the counters.
'use strict';
const RL = require('./ratelimit.js');

module.exports = async function rateLimitEdgeTests(ok) {
  const req = (h, url) => new Request(url || 'https://ov.test/api/check?claim=x', { headers: h || {} });
  const okRes = () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  const ctx = (h, method, next) => ({ request: new Request('https://ov.test/api/ref?id=x', { method: method || 'GET', headers: h || {} }), next: next || (() => okRes()) });
  const fakeCache = () => { const m = new Map(), ttl = new Map(); return { m, ttl, match: async u => m.has(u) ? new Response(m.get(u)) : undefined,
    put: async (u, r) => { ttl.set(u, r.headers.get('cache-control')); m.set(u, await r.text()); } }; };
  const quiet = async (f) => { const ce = console.error; console.error = () => {}; try { return await f(); } finally { console.error = ce; } };

  // --- client key ---------------------------------------------------------------------------------
  ok(RL.clientKey(req({ 'cf-connecting-ip': '1.1.1.1', 'x-real-ip': '2.2.2.2' })) === '1.1.1.1', 'rl key: cf-connecting-ip wins');
  ok(RL.clientKey(req({ 'x-real-ip': '2.2.2.2' })) === '2.2.2.2', 'rl key: x-real-ip when Cloudflare\'s header is absent');
  ok(RL.clientKey(req()) === 'anon', 'rl key: no IP header → one shared "anon" bucket');

  // --- limiter --------------------------------------------------------------------------------------
  let t = 0;
  const L = RL.limiter({ max: 2, windowMs: 1000, now: () => t });
  const a = L.rateLimit('k'), b = L.rateLimit('k'), c = L.rateLimit('k');
  ok(a.ok && a.remaining === 1 && b.ok && b.remaining === 0 && !c.ok && c.remaining === 0, 'rl limiter: custom max is honoured (2 pass, 3rd refused, remaining never negative)');
  t = 999;
  ok(L.rateLimit('k').retryAfter === 1, 'rl limiter: Retry-After is at least 1 s at the very end of a window');
  t = 1000;
  ok(L.rateLimit('k').ok, 'rl limiter: custom window reopens at windowMs');

  // sweep: a full store of EXPIRED windows is swept (live keys kept); a full store of LIVE windows is cleared (fail open)
  t = 0;
  const S = RL.limiter({ now: () => t });
  for (let i = 0; i < RL.KEEP - 1; i++) S.rateLimit('old' + i);
  t = 30000; S.rateLimit('live');
  t = 60000; S.rateLimit('new');
  ok(S.size() === 2, 'rl limiter: a full store sweeps only expired windows (live key + new key kept: ' + S.size() + ')');
  t = 0;
  const F = RL.limiter({ max: 1, now: () => t });
  F.rateLimit('hot'); ok(!F.rateLimit('hot').ok, 'rl limiter: fixture key is over its limit');
  for (let i = 0; i < RL.KEEP; i++) F.rateLimit('k' + i);
  ok(F.size() <= RL.KEEP && F.rateLimit('hot').ok, 'rl limiter: a store full of live windows is cleared — documented fail-open, an over-limit key gets a fresh window');

  // --- 429 body -------------------------------------------------------------------------------------
  const r429 = RL.tooMany({ retryAfter: 7 }, 60, 60000, '/api/ref');
  const j = await r429.json();
  ok(r429.status === 429 && j.state === 'rate-limited' && j.limit === 60 && j.windowSeconds === 60 && j.retryAfter === 7 && /Retry after 7 s/.test(j.error), 'rl 429: /api/* body is the API shape with limit, window and Retry-After');
  ok(r429.headers.get('cache-control') === 'no-store' && r429.headers.get('x-ratelimit-remaining') === '0' && /retry-after/.test(r429.headers.get('access-control-expose-headers')),
    'rl 429: no-store, remaining 0, Retry-After exposed to browsers (CORS)');
  const m429 = await RL.tooMany({ retryAfter: 3 }, 60, 60000, '/mcp').json();
  ok(m429.jsonrpc === '2.0' && m429.id === null && m429.error.code === -32029, 'rl 429: /mcp body is a JSON-RPC error (id null, code -32029)');

  // --- shared store ---------------------------------------------------------------------------------
  const sc = fakeCache();
  const s1 = await RL.sharedHit(sc, req(), 'a b/c', 60000, 6e6 + 15000);
  ok(s1.count === 1 && s1.retryAfter === 45 && [...sc.m.keys()][0] === 'https://ov.test/__ratelimit/a%20b%2Fc/100', 'rl shared: one key per client per aligned window, the key URL-encoded (no path injection)');
  ok(sc.ttl.get([...sc.m.keys()][0]) === 'max-age=45', 'rl shared: the stored count expires with its window');
  sc.m.set([...sc.m.keys()][0], 'garbage');
  ok((await RL.sharedHit(sc, req(), 'a b/c', 60000, 6e6 + 16000)).count === 1, 'rl shared: an unreadable stored count restarts at 1 (never NaN → unlimited)');
  ok((await RL.sharedHit(sc, req(), 'a b/c', 60000, 6e6 + 60000)).count === 1, 'rl shared: the next aligned window starts a new count');

  // --- middleware -------------------------------------------------------------------------------------
  t = 6e6;
  const pre = fakeCache();
  pre.m.set('https://ov.test/__ratelimit/9.9.9.9/100', '49');
  const mw = RL.middleware({ now: () => t, cache: pre });
  const res = await mw(ctx({ 'cf-connecting-ip': '9.9.9.9' }));
  ok(res.status === 200 && res.headers.get('x-ratelimit-remaining') === '10', 'rl mw: x-ratelimit-remaining reports the lower of the isolate and the shared count (60 − 50 = 10)');

  const putFails = RL.middleware({ now: () => t, cache: { match: async () => undefined, put: async () => { throw new Error('put down'); } } });
  const st = await quiet(async () => { const out = []; for (let i = 0; i < 61; i++) out.push((await putFails(ctx({ 'cf-connecting-ip': '8.8.8.8' }))).status); return out; });
  ok(st.slice(0, 60).every(s => s === 200) && st[60] === 429, 'rl mw: a failing cache WRITE also falls back to the in-memory limit (still 429 at 61)');

  const opt = RL.middleware({ now: () => t, cache: null });
  for (let i = 0; i < 100; i++) await opt(ctx({ 'cf-connecting-ip': '7.7.7.7' }, 'OPTIONS', () => new Response(null, { status: 204 })));
  const after = await opt(ctx({ 'cf-connecting-ip': '7.7.7.7' }));
  ok(after.status === 200 && after.headers.get('x-ratelimit-remaining') === '59', 'rl mw: OPTIONS preflights are never counted (100 preflights, the next GET is call 1)');

  let threw = null, red = null;
  try { red = await opt(ctx({ 'cf-connecting-ip': '6.6.6.6' }, 'GET', () => Response.redirect('https://ov.test/', 302))); } catch (e) { threw = e; }
  ok(!threw && red && red.status === 302, 'rl mw: a response with immutable headers is passed through, not turned into an error');

  const noCaches = RL.middleware({ now: () => t });
  ok((await noCaches(ctx({ 'cf-connecting-ip': '5.4.3.2' }))).status === 200 && typeof caches === 'undefined', 'rl mw: no Cache API in the runtime (Node, local dev) → in-memory layer only, still serves');
};
