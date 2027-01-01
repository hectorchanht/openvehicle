/* OpenVehicle for AIs — the claim check and the citation as one call.
 * Same vehicle.js claimCheck / liveCheck as the page: no second matcher, no copy of canon.
 *   GET  /api/check?claim=<text>[&live=0]  -> {state: found|none, hits:[…], near, seed}
 *   GET  /api/ref?id=<dawn.…>[&live=0]      -> {state: found|none, ref, cite, live}
 *   POST /mcp                               -> remote MCP (Streamable HTTP, stateless, JSON responses):
 *                                              tools check_claim + get_reference, same answers;
 *                                              2026-07-28 (per-request _meta) and the initialize versions
 * Reads refs.json from the same deployment (the static file the page reads) and the live canon
 * page for the live check. Stores nothing, no keys, no paid API. CORS *.
 * Plain script: module.exports for node / the Pages Functions bundle, window.OpenVehicleAnswer in a browser.
 */
(function (root) {
  'use strict';

  var V = typeof require === 'function' ? require('./vehicle.js') : root.OpenVehicle;
  var VERSION = '1.1.0';
  var NOTE = 'OpenVehicle finds what Dawn canon says about a claim; it does not rule the claim true or false. Canon owns every fact.';
  var SIBLINGS = {
    dawnsci: { url: 'https://dawnsci.dawnstudio.app/', for: 'numbers: physical constants and units, graded by source, refused when unverifiable' },
    canon: { url: 'https://dawnstudio.app/canon', for: 'the source every OpenVehicle reference quotes' }
  };
  var LIVE_TTL = 60; // seconds the edge may reuse one read of the canon page (protects canon from API traffic)

  // One canon read per call, shared by every hit (same as the page's canonFetch).
  function once(fetchFn) {
    var p = null;
    return function (url, opts) {
      if (!p) p = Promise.resolve().then(function () { return fetchFn(url, opts); })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
      return p.then(function (txt) { return { ok: true, text: function () { return Promise.resolve(txt); } }; });
    };
  }

  function liveOut(res) {
    var o = { state: res.state, against: V.CANON_URL };
    if (res.state === 'changed') o.canonNow = res.canon; // canon wins: the new text, verbatim
    return o;
  }
  function skipped() { return { state: 'skipped', against: V.CANON_URL }; }

  function refOut(r) {
    var o = { id: r.id, label: r.label, title: r.title, value: r.value, valueLang: r.valueLang || 'zh-Hant',
      resolve: r.resolve, cite: V.citeUrl(r.id), source: r.source, taken: r.taken, corrections: r.corrections };
    if (r.gloss) o.gloss = r.gloss;
    if (r.withdrawn) o.withdrawn = r.withdrawn;
    return o;
  }

  function registryOut(reg) {
    return { url: V.HOME + 'refs.json', updated: (reg && reg.updated) || null,
      refs: ((reg && reg.refs) || []).filter(function (r) { return !r.withdrawn; }).length };
  }

  // claim -> the API answer. The match part is exactly V.claimCheck(reg, claim); this only adds
  // the citation fields, the live check per hit and, for 未有收錄, the ingest seed.
  function check(reg, claim, opts) {
    opts = opts || {};
    var c = V.claimCheck(reg, claim);
    var date = opts.date || new Date().toISOString().slice(0, 10);
    var base = { claim: c.claim, state: c.state, hits: [], near: c.near, seed: null, registry: registryOut(reg),
      checked: date, note: NOTE, cite: c.claim ? V.claimUrl(c.claim) : null };
    if (c.state === 'empty') { base.error = 'claim is empty'; return Promise.resolve(base); }
    if (c.state === 'too-long') { base.error = 'claim is over ' + V.CLAIM_MAX + ' characters; send one claim at a time'; return Promise.resolve(base); }
    if (c.state === 'none') {
      base.seed = V.ingestSeed(reg, c, date);
      base.seed.file = V.seedIssueUrl(base.seed);
      base.terms = c.terms;
      return Promise.resolve(base);
    }
    var f = opts.live === false || !opts.fetch ? null : once(opts.fetch);
    return Promise.all(c.hits.map(function (h) {
      var out = refOut(h.ref);
      out.matched = { words: h.words, fields: h.fields, terms: h.terms, score: h.score, cover: h.cover };
      if (!f) { out.live = skipped(); return out; }
      return V.liveCheck(h.ref, f).then(function (res) { out.live = liveOut(res); return out; });
    })).then(function (hits) { base.hits = hits; return base; });
  }

  // ref id -> the reference + live check. Withdrawn refs still resolve (citations must not break).
  function ref(reg, id, opts) {
    opts = opts || {};
    var r = V.findRef(reg, String(id == null ? '' : id).trim());
    var cite = V.citeUrl(String(id == null ? '' : id).trim());
    if (!r || V.refProblems(r).length) {
      return Promise.resolve({ id: id, state: 'none', ref: null, cite: cite, registry: registryOut(reg), note: NOTE,
        error: 'no reference with this id (未有收錄); list every id at ' + V.HOME + 'refs.json' });
    }
    var out = { id: r.id, state: 'found', ref: refOut(r), cite: cite, registry: registryOut(reg), note: NOTE };
    if (opts.live === false || !opts.fetch) { out.live = skipped(); return Promise.resolve(out); }
    return V.liveCheck(r, once(opts.fetch)).then(function (res) { out.live = liveOut(res); return out; });
  }

  // ------------------------------------------------------------------------------ MCP
  // Two eras on one endpoint (MCP specification 2026-07-28, "Versioning"). MODERN has no handshake: each
  // request names its version in _meta and repeats it in the headers. PROTOCOLS open with `initialize`.
  var MODERN = '2026-07-28';
  var PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
  var META = 'io.modelcontextprotocol/';
  var SERVER = { name: 'openvehicle', title: 'OpenVehicle — Dawn canon facts', version: VERSION };
  var CACHE = { ttlMs: 300000, cacheScope: 'public' };
  var TOOLS = [
    { name: 'check_claim',
      title: 'Check a claim against Dawn canon',
      description: 'Find what Dawn canon (dawnstudio.app/canon) says about a claim. Returns state "found" with the canon ' +
        'references that speak to it (verbatim canon text, truth label, resolve-back link, citation URL, the exact words that ' +
        'matched, and a live check against the canon page), or state "none" (未有收錄: canon has not ruled; never a guess) with ' +
        'an ingest seed. It does not rule the claim true or false: read canon\'s words. Facts only — for numbers (physical ' +
        'constants, units) use DawnSci, https://dawnsci.dawnstudio.app/.',
      inputSchema: { type: 'object', properties: {
        claim: { type: 'string', description: 'One claim, English or Chinese, at most 500 characters.' },
        live: { type: 'boolean', description: 'Check each hit against the live canon page (default true).' } },
        required: ['claim'] },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true } },
    { name: 'get_reference',
      title: 'Get a Dawn canon reference by id',
      description: 'Resolve a citation id such as dawn.canon.gate-ratchet to its reference (verbatim canon value, title, ' +
        'source, resolve-back link, correction history) plus a live check against the canon page. Every id is listed at ' +
        V.HOME + 'refs.json.',
      inputSchema: { type: 'object', properties: {
        id: { type: 'string', description: 'Reference id, dawn.<area>.<name>.' },
        live: { type: 'boolean', description: 'Check against the live canon page (default true).' } },
        required: ['id'] },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true } }
  ];
  var INSTRUCTIONS = 'OpenVehicle oracles facts from Dawn canon; DawnSci (https://dawnsci.dawnstudio.app/) oracles numbers. ' +
    'Use check_claim for a sentence, get_reference for a citation id. Quote canon\'s value and give the cite URL; ' +
    'state "none" means canon has not ruled — say so, do not guess.';

  function rpcError(id, code, message, data) {
    var e = { code: code, message: message };
    if (data) e.data = data;
    return { jsonrpc: '2.0', id: id === undefined ? null : id, error: e };
  }

  // One JSON-RPC message -> a response object, or null for a notification. getReg() -> Promise<registry>.
  function mcpOne(msg, getReg, opts) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
      return Promise.resolve(rpcError(msg && msg.id, -32600, 'Invalid Request'));
    var id = msg.id, p = msg.params || {};
    if (id === undefined) return Promise.resolve(null); // notifications (initialized, cancelled) need no answer
    var ok = function (result) { return { jsonrpc: '2.0', id: id, result: result }; };
    switch (msg.method) {
      case 'initialize':
        return Promise.resolve(ok({
          protocolVersion: PROTOCOLS.indexOf(p.protocolVersion) !== -1 ? p.protocolVersion : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER,
          instructions: INSTRUCTIONS }));
      case 'ping': return Promise.resolve(ok({}));
      case 'tools/list': return Promise.resolve(ok({ tools: TOOLS }));
      case 'tools/call':
        var a = p.arguments || {}, o = { fetch: opts.fetch, live: a.live !== false, date: opts.date };
        var run = p.name === 'check_claim' ? function (reg) { return check(reg, a.claim, o); }
          : p.name === 'get_reference' ? function (reg) { return ref(reg, a.id, o); } : null;
        if (!run) return Promise.resolve(rpcError(id, -32602, 'Unknown tool: ' + p.name));
        return getReg().then(run).then(function (r) {
          return ok({ content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r, isError: !!r.error && r.state !== 'none' });
        }, function (e) {
          return ok({ content: [{ type: 'text', text: 'OpenVehicle registry unreachable: ' + e.message }], isError: true });
        });
      default: return Promise.resolve(rpcError(id, -32601, 'Method not found: ' + msg.method));
    }
  }

  function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function isModern(m) { return isObject(m) && isObject(m.params) && isObject(m.params._meta) && m.params._meta[META + 'protocolVersion'] !== undefined; }

  // A header value as text; MCP sends non-ASCII names as =?base64?…?=. Null when it cannot be read.
  function headerText(value) {
    var b64 = /^=\?base64\?(.*)\?=$/.exec(value || '');
    if (!b64) return value;
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(b64[1]), function (c) { return c.charCodeAt(0); })); } catch (e) { return null; }
  }

  function unsupported(id, requested) {
    return rpcError(id, -32022, 'Unsupported protocol version', { supported: [MODERN].concat(PROTOCOLS), requested: requested });
  }

  // What is wrong with a 2026-07-28 request, as an error response, or null.
  function modernFault(msg, headers) {
    var id = msg.id, meta = msg.params._meta, version = meta[META + 'protocolVersion'];
    if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || (typeof id !== 'string' && typeof id !== 'number')) return rpcError(null, -32600, 'Invalid Request');
    var pairs = [['MCP-Protocol-Version', headers.get('mcp-protocol-version'), version], ['Mcp-Method', headers.get('mcp-method'), msg.method]];
    if (msg.method === 'tools/call') pairs.push(['Mcp-Name', headerText(headers.get('mcp-name')), msg.params.name]);
    for (var i = 0; i < pairs.length; i++)
      if (pairs[i][1] !== pairs[i][2]) return rpcError(id, -32020, 'Header mismatch: ' + pairs[i][0] + ' is missing or does not match the body');
    if (version !== MODERN) return unsupported(id, version);
    if (!isObject(meta[META + 'clientCapabilities'])) return rpcError(id, -32602, 'Invalid params: _meta lacks ' + META + 'clientCapabilities');
    return null;
  }

  // One parsed POST body -> {status, body}; body null = no answer needed. Both eras; the tools run in mcpOne.
  function mcpPost(msg, headers, getReg, opts) {
    var out = function (status, body) { return { status: status, body: body }; };
    var sent = headers.get('mcp-protocol-version');
    if (Array.isArray(msg)) { // batches belong to the older versions only
      if (sent === MODERN || msg.some(isModern)) return Promise.resolve(out(400, rpcError(null, -32600, 'Invalid Request: ' + MODERN + ' takes one message per POST')));
      return Promise.all(msg.map(function (m) { return mcpOne(m, getReg, opts); })).then(function (rs) {
        rs = rs.filter(function (x) { return x !== null; });
        return rs.length ? out(200, rs) : out(202, null);
      });
    }
    if (isObject(msg) && msg.id !== undefined) {
      if (isModern(msg)) {
        var wrong = modernFault(msg, headers);
        if (wrong) return Promise.resolve(out(400, wrong));
        var done = function (result) {
          var r = { resultType: 'complete' };
          for (var k in result) r[k] = result[k];
          r._meta = {}; r._meta[META + 'serverInfo'] = SERVER;
          return out(200, { jsonrpc: '2.0', id: msg.id, result: r });
        };
        if (msg.method === 'server/discover') return Promise.resolve(done({ supportedVersions: [MODERN].concat(PROTOCOLS), capabilities: { tools: {} },
          instructions: INSTRUCTIONS, ttlMs: CACHE.ttlMs, cacheScope: CACHE.cacheScope }));
        if (msg.method === 'tools/list') return Promise.resolve(done({ tools: TOOLS, ttlMs: CACHE.ttlMs, cacheScope: CACHE.cacheScope }));
        if (msg.method === 'tools/call') return mcpOne(msg, getReg, opts).then(function (r) { return r.result ? done(r.result) : out(200, r); });
        return Promise.resolve(out(404, rpcError(msg.id, -32601, 'Method not found: ' + msg.method)));
      }
      if (sent === MODERN) return Promise.resolve(out(400, rpcError(msg.id, -32602, 'Invalid params: _meta lacks ' + META + 'protocolVersion')));
      if (sent !== null && msg.method !== 'initialize' && PROTOCOLS.indexOf(sent) === -1) return Promise.resolve(out(400, unsupported(msg.id, sent)));
    }
    return mcpOne(msg, getReg, opts).then(function (r) { return r ? out(200, r) : out(202, null); });
  }

  // ------------------------------------------------------------------------------ HTTP
  var CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id',
    'access-control-expose-headers': 'x-openvehicle-version' };

  function json(body, status, version) {
    var h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
    for (var k in CORS) h[k] = CORS[k];
    if (version) h['x-openvehicle-version'] = version;
    return new Response(body === null ? null : JSON.stringify(body), { status: status, headers: h });
  }

  // Pages Functions entry, shared by functions/api/check.js, functions/api/ref.js and functions/mcp.js.
  // env.ASSETS serves this deployment's own /refs.json; fetchFn reads the live canon page.
  function handle(kind, request, env, fetchFn) {
    env = env || {};
    var version = env.CF_PAGES_COMMIT_SHA || null;
    if (request.method === 'OPTIONS') return Promise.resolve(json(null, 204, version));
    var url = new URL(request.url);
    var f = fetchFn || function (u) { return fetch(u, { cf: { cacheTtl: LIVE_TTL, cacheEverything: true } }); };
    var getReg = function () {
      return env.ASSETS.fetch(new Request(new URL('/refs.json', url).toString()))
        .then(function (r) { if (!r.ok) throw new Error('refs.json HTTP ' + r.status); return r.json(); });
    };
    var live = url.searchParams.get('live') !== '0';
    if (kind === 'mcp') {
      if (request.method !== 'POST') {
        var r405 = json(rpcError(null, -32000, 'Method not allowed: POST JSON-RPC to /mcp (no SSE stream)'), 405, version);
        r405.headers.set('allow', 'POST, OPTIONS');
        return Promise.resolve(r405);
      }
      return request.text().then(function (txt) {
        var msg; try { msg = JSON.parse(txt); } catch (e) { return json(rpcError(null, -32700, 'Parse error'), 400, version); }
        return mcpPost(msg, request.headers, getReg, { fetch: f }).then(function (r) { return json(r.body, r.status, version); });
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return Promise.resolve(json({ error: 'GET only' }, 405, version));
    return getReg().then(function (reg) {
      if (kind === 'check') return check(reg, url.searchParams.get('claim'), { fetch: f, live: live })
        .then(function (r) { return json(r, r.state === 'empty' || r.state === 'too-long' ? 400 : 200, version); });
      return ref(reg, url.searchParams.get('id'), { fetch: f, live: live })
        .then(function (r) { return json(r, r.state === 'found' ? 200 : 404, version); });
    }, function (e) { return json({ state: 'unreachable', error: 'registry unreachable: ' + e.message }, 503, version); });
  }

  var api = { VERSION: VERSION, NOTE: NOTE, SIBLINGS: SIBLINGS, TOOLS: TOOLS, MODERN: MODERN, PROTOCOLS: PROTOCOLS, INSTRUCTIONS: INSTRUCTIONS,
    check: check, ref: ref, mcpOne: mcpOne, handle: handle };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenVehicleAnswer = api;
})(typeof window !== 'undefined' ? window : this);
