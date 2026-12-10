#!/usr/bin/env node
// Live smoke test of a deployed OpenVehicle API + MCP: `node smoke.js <base-url> [commit-sha]`.
// Waits (up to ~8 min) until <base>/api/check answers — and, when a sha is given and the deployment
// reports one, until it is that commit — then fails (exit 1) unless the deployed API returns
// exactly what vehicle.js claimCheck returns on the deployed refs.json for the fixture claims
// (hit / near-miss / no-match), every hit is live-checked `match` against the canon page, and the
// MCP tools give the same answers.
'use strict';
const V = require('./vehicle.js');
const A = require('./answer.js');
const base = (process.argv[2] || 'https://openvehicle.dawnstudio.app').replace(/\/$/, '');
const sha = process.argv[3] || '';
let failed = 0, passed = 0;
function ok(c, name) { if (c) passed++; else { failed++; console.error('FAIL ' + name); } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => k === 'checked' || k === 'live' ? undefined : v));
const FIX = [['hit', '學校係完全免費、冇廣告'], ['hit-en', 'Knowledge is the only wealth that grows when shared'],
  ['near-miss', 'The gate at the airport closes at 9pm'], ['no-match', 'What is the capital of France?']];

async function waitDeployed() {
  for (let i = 0; i < 48; i++) {
    try {
      const r = await fetch(base + '/api/check?live=0&claim=ping', { cache: 'no-store' });
      const v = r.headers.get('x-openvehicle-version');
      if (r.ok && /json/.test(r.headers.get('content-type') || '') && (!sha || !v || v === sha)) {
        console.log('deployed: ' + base + ' version ' + (v || '(not reported)'));
        return;
      }
      console.log('waiting for ' + base + ' (HTTP ' + r.status + ', version ' + v + ')');
    } catch (e) { console.log('waiting for ' + base + ': ' + e.message); }
    await sleep(10000);
  }
  throw new Error('deployment never answered with ' + (sha || 'the API'));
}

async function rpc(body) {
  const r = await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) });
  return { status: r.status, json: r.status === 202 ? null : await r.json() };
}

(async () => {
  await waitDeployed();
  const reg = await (await fetch(base + '/refs.json', { cache: 'no-store' })).json();
  for (const [kind, claim] of FIX) {
    const local = await A.check(reg, claim, { live: false });
    const c = V.claimCheck(reg, claim);
    const r = await fetch(base + '/api/check?claim=' + encodeURIComponent(claim), { cache: 'no-store' });
    const j = await r.json();
    ok(r.status === 200 && r.headers.get('access-control-allow-origin') === '*', kind + ': 200 + CORS *');
    ok(j.state === c.state && j.state === (kind.startsWith('hit') ? 'found' : 'none'), kind + ': state ' + j.state + ' == claimCheck ' + c.state);
    ok(JSON.stringify(strip(j)) === JSON.stringify(strip(local)), kind + ': deployed answer == vehicle.js claimCheck on deployed refs.json');
    ok(j.hits.every(h => h.live && h.live.state === 'match'), kind + ': every hit live-checked match against canon (' + j.hits.map(h => h.live && h.live.state).join() + ')');
    const m = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_claim', arguments: { claim } } });
    ok(m.json && m.json.result && JSON.stringify(strip(m.json.result.structuredContent)) === JSON.stringify(strip(local)), kind + ': MCP check_claim == same answer');
  }
  const rf = await fetch(base + '/api/ref?id=dawn.canon.gate-ratchet'); const rj = await rf.json();
  ok(rf.status === 200 && rj.state === 'found' && rj.ref.value === V.findRef(reg, 'dawn.canon.gate-ratchet').value && rj.live.state === 'match', '/api/ref gate-ratchet: reference + live match');
  const nf = await fetch(base + '/api/ref?id=dawn.canon.nope');
  ok(nf.status === 404 && (await nf.json()).state === 'none', '/api/ref unknown → 404 none');
  const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } });
  ok(init.json && init.json.result && init.json.result.serverInfo.name === 'openvehicle', 'MCP initialize');
  ok((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status === 202, 'MCP notification → 202');
  const tl = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  ok(tl.json && tl.json.result.tools.map(t => t.name).join() === 'check_claim,get_reference', 'MCP tools/list');
  for (const [p, init] of [['/api/check?live=0&claim=ping', {}], ['/api/ref?live=0&id=dawn.canon.gate-ratchet', {}],
    ['/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }) }]]) {
    const r = await fetch(base + p, init);
    ok(r.headers.get('x-ratelimit-limit') === '60' && /^\d+$/.test(r.headers.get('x-ratelimit-remaining') || ''), p.split('?')[0] + ' runs behind the rate limit (x-ratelimit-limit ' + r.headers.get('x-ratelimit-limit') + ')');
  }
  const llms = await fetch(base + '/llms.txt');
  ok(llms.ok && /dawnsci\.dawnstudio\.app/.test(await llms.text()), '/llms.txt served, names DawnSci');
  console.log(passed + ' passed, ' + failed + ' failed (' + base + ')');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FAIL smoke: ' + e.message); process.exit(1); });
