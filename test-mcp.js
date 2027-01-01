#!/usr/bin/env node
// POST /mcp in both protocol eras (answer.js): 2026-07-28 per-request _meta beside the initialize versions.
// Offline, fixtures only; run by test.js. Real SDK clients against a deployment: smoke-mcp.mjs.
'use strict';
const V = require('./vehicle.js');
const A = require('./answer.js');
const M = 'io.modelcontextprotocol/', NEW = '2026-07-28';

module.exports = async function mcpTests(ok) {
  const value = '一間俾所有人嘅學校：完全免費、冇廣告、唔抽水。';
  const reg = { updated: '2026-12-06', refs: [{ id: 'dawn.canon.open-school', label: 'canon', title: { en: 'Open School', zh: 'Open School' }, value, valueLang: 'zh-Hant',
    source: { url: V.CANON_URL, section: 'Open School', owner: 'fixture' }, resolve: V.resolveUrl('Open School'), taken: '2026-12-06', corrections: [] }] };
  const canon = () => Promise.resolve(new Response('<main><h2>Open School</h2>\n<p>' + value + '</p></main>'));
  const env = { ASSETS: { fetch: () => Promise.resolve(new Response(JSON.stringify(reg))) } };
  const post = async (body, headers) => {
    const r = await A.handle('mcp', new Request('https://ov.test/mcp', { method: 'POST', headers: headers || {}, body: JSON.stringify(body) }), env, canon);
    const t = await r.text();
    return { status: r.status, body: t && JSON.parse(t) };
  };
  const old = (method, params, headers) => post({ jsonrpc: '2.0', id: 1, method, params }, headers);
  const modern = (method, params, headers, meta) => post(
    { jsonrpc: '2.0', id: 'a', method, params: Object.assign({}, params, { _meta: Object.assign({ [M + 'protocolVersion']: NEW, [M + 'clientCapabilities']: {} }, meta) }) },
    Object.assign({ 'mcp-protocol-version': NEW, 'mcp-method': method }, params && params.name ? { 'mcp-name': params.name } : {}, headers));
  const code = (r) => r.status + ' ' + (r.body.error ? r.body.error.code : 'result');

  // the same answer in both eras, for both tools
  for (const [name, args, state] of [['check_claim', { claim: '學校係完全免費、冇廣告' }, 'found'], ['check_claim', { claim: 'What is the capital of France?' }, 'none'],
    ['check_claim', { claim: '' }, 'empty'], ['get_reference', { id: 'dawn.canon.open-school' }, 'found'], ['get_reference', { id: 'dawn.canon.nope' }, 'none']]) {
    const a = (await old('tools/call', { name, arguments: args })).body.result, b = (await modern('tools/call', { name, arguments: args })).body.result;
    ok(b && b.structuredContent.state === state && b.resultType === 'complete' && b.isError === (state === 'empty') && b._meta[M + 'serverInfo'].name === 'openvehicle' &&
      JSON.stringify(b.structuredContent) === JSON.stringify(a.structuredContent) && a.resultType === undefined, 'MCP ' + NEW + ' ' + name + ' ' + state + ' == the answer of the older versions');
  }

  // discovery
  const d = (await modern('server/discover')).body.result, l = (await modern('tools/list')).body.result;
  ok(d.supportedVersions.join() === [NEW].concat(A.PROTOCOLS).join() && d.capabilities.tools && d.instructions === A.INSTRUCTIONS, 'MCP server/discover: every version, tools, instructions');
  ok(l.tools.map(t => t.name).join() === 'check_claim,get_reference' && [d, l].every(r => r.resultType === 'complete' && r.ttlMs > 0 && r.cacheScope === 'public'), 'MCP ' + NEW + ' tools/list and discover carry resultType and cache fields');
  for (const m of ['ping', 'initialize', 'resources/list']) ok(code(await modern(m)) === '404 -32601', 'MCP ' + NEW + ': ' + m + ' → 404 method not found');
  ok(code(await modern('tools/call', { name: 'nope' })) === '200 -32602', 'MCP ' + NEW + ': unknown tool → -32602');

  // headers must repeat the body
  const call = { name: 'get_reference', arguments: { id: 'dawn.canon.open-school' } };
  ok(code(await modern('tools/call', call, { 'mcp-name': '=?base64?' + btoa('get_reference') + '?=' })) === '200 result', 'MCP ' + NEW + ': a base64 Mcp-Name is read');
  for (const [why, headers, meta, want] of [['another method', { 'mcp-method': 'tools/list' }, {}, -32020], ['another tool', { 'mcp-name': 'check_claim' }, {}, -32020], ['a broken base64 name', { 'mcp-name': '=?base64?%?=' }, {}, -32020],
    ['another version', { 'mcp-protocol-version': '2025-11-25' }, {}, -32020], ['an unknown version', { 'mcp-protocol-version': '1900-01-01' }, { [M + 'protocolVersion']: '1900-01-01' }, -32022],
    ['no clientCapabilities', {}, { [M + 'clientCapabilities']: undefined }, -32602]])
    ok(code(await modern('tools/call', call, headers, meta)) === '400 ' + want, 'MCP ' + NEW + ': ' + why + ' → 400 ' + want);
  ok(code(await old('tools/list', {}, { 'mcp-protocol-version': NEW })) === '400 -32602', 'MCP ' + NEW + ' header without _meta → 400 -32602');
  const un = await old('tools/list', {}, { 'mcp-protocol-version': '1999-01-01' });
  ok(code(un) === '400 -32022' && un.body.error.data.supported[0] === NEW && un.body.error.data.requested === '1999-01-01', 'MCP unknown version header → 400 -32022, lists the versions');
  const ask = { jsonrpc: '2.0', id: 1, method: 'ping', params: { _meta: { [M + 'protocolVersion']: NEW } } };
  ok(code(await post([ask])) === '400 -32600' && code(await post([{ jsonrpc: '2.0', id: 1, method: 'ping' }], { 'mcp-protocol-version': NEW })) === '400 -32600', 'MCP ' + NEW + ': no batches');
  ok(code(await post(Object.assign({}, ask, { id: null }), { 'mcp-protocol-version': NEW, 'mcp-method': 'ping' })) === '400 -32600', 'MCP ' + NEW + ': a null id is invalid');
  ok((await post({ jsonrpc: '2.0', method: 'notifications/cancelled', params: ask.params }, { 'mcp-protocol-version': NEW })).status === 202, 'MCP ' + NEW + ' notification → 202');

  // the older versions keep working
  ok(A.PROTOCOLS.join() === '2025-11-25,2025-06-18,2025-03-26,2024-11-05', 'MCP: the initialize versions, newest first');
  for (const v of A.PROTOCOLS) {
    const r = await old('initialize', { protocolVersion: v });
    ok(r.body.result.protocolVersion === v && code(await old('tools/list', {}, { 'mcp-protocol-version': v })) === '200 result', 'MCP ' + v + ': initialize and tools/list still answer');
  }
  const pre = await A.handle('mcp', new Request('https://ov.test/mcp', { method: 'OPTIONS' }), env);
  ok(['mcp-protocol-version', 'mcp-method', 'mcp-name'].every(h => pre.headers.get('access-control-allow-headers').includes(h)), 'MCP preflight allows the ' + NEW + ' headers');
};
if (require.main === module) {
  let bad = 0, good = 0;
  module.exports((c, n) => { if (c) good++; else { bad++; console.error('FAIL ' + n); } }).then(() => { console.log(good + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0); });
}
