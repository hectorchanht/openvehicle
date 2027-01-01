#!/usr/bin/env node
// Live check of /mcp with the official MCP SDK clients: node smoke-mcp.mjs [base-url] [commit-sha]. Exit 1 on any mismatch.
//   npm install --no-save @modelcontextprotocol/client@2 @modelcontextprotocol/sdk@1
// v2 speaks 2026-07-28, v1 speaks 2025-11-25. Both must give what /api/check and /api/ref give.
// With a sha, first waits (up to 2 min) until /mcp reports it five times in a row: a rollout answers from old and new for a while.
import assert from 'node:assert/strict';
import * as v2 from '@modelcontextprotocol/client';
import { Client as V1Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport as V1Transport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Reading a CI log needs a login; an annotation does not.
process.on('uncaughtException', (e) => {
  console.error(e);
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=smoke-mcp::${String(e?.message ?? e).slice(0, 1500).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
  process.exit(1);
});

const base = (process.argv[2] || 'https://openvehicle.dawnstudio.app').replace(/\/$/, ''), url = new URL(base + '/mcp'), sha = process.argv[3];
for (let i = 0, streak = 0; sha && streak < 5; i++) {
  const seen = await fetch(url, { method: 'OPTIONS' }).then((r) => r.headers.get('x-openvehicle-version'), (e) => e.message);
  streak = seen === sha ? streak + 1 : 0;
  assert.ok(i < 60, `/mcp never settled on ${sha} (last: ${seen})`);
  await new Promise((r) => setTimeout(r, streak ? 200 : 2000));
}
const ASKS = [['check_claim', { claim: '學校係完全免費、冇廣告' }, '/api/check', 'found'], ['check_claim', { claim: 'What is the capital of France?' }, '/api/check', 'none'],
  ['get_reference', { id: 'dawn.canon.gate-ratchet' }, '/api/ref', 'found'], ['get_reference', { id: 'dawn.canon.nope' }, '/api/ref', 'none']];
const same = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k === 'checked' ? undefined : v))); // the date may turn between two calls
const want = await Promise.all(ASKS.map(async ([, args, path]) => (await fetch(`${base}${path}?${new URLSearchParams(args)}`, { signal: AbortSignal.timeout(20000) })).json()));
const info = { name: 'openvehicle-live-check', version: '1.0.0' };
for (const [label, client, transport] of [
  ['SDK v2, 2026-07-28', new v2.Client(info, { versionNegotiation: { mode: { pin: '2026-07-28' } } }), new v2.StreamableHTTPClientTransport(url)],
  ['SDK v1, 2025-11-25', new V1Client(info), new V1Transport(url)],
]) {
  await client.connect(transport);
  assert.equal(client.getServerVersion()?.name, 'openvehicle', label);
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name), ['check_claim', 'get_reference'], label);
  for (const [i, [name, args, path, state]] of ASKS.entries()) {
    const r = await client.callTool({ name, arguments: args });
    assert.deepEqual([r.structuredContent.state, r.isError], [state, false], `${label} ${name}`);
    assert.deepEqual(same(r.structuredContent), same(want[i]), `${label} ${name} ${JSON.stringify(args)} equals ${path}`);
    console.log(`ok ${label} ${name} ${JSON.stringify(args)} -> ${state}`);
  }
  await client.close();
}
console.log('mcp smoke ok: ' + url);
