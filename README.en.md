# OpenVehicle

**[繁體中文](README.md) | [English](README.en.md)**

OpenVehicle — the canon's reference rails: citable facts and fact-check for everyone.

Live: https://openvehicle.dawnstudio.app/ · Founding brief: [docs/FOUNDING-BRIEF.md](docs/FOUNDING-BRIEF.md)

## Files
- `index.html` — the page (EN / 繁中): the reference card and the list of all references (both generated blocks).
- `vehicle.js` — core: reads canon sections, validates refs, applies canon changes as corrections, builds citation URLs, checks a ref against the live canon page, and the claim check (`claimCheck`: claim → matching refs with the words that matched, or 未有收錄 + ingest seed). No dependencies.
- `.github/ISSUE_TEMPLATE/ingest-seed.yml` — the issue form a 未有收錄 seed is filed through (by the visitor, under their own account).
- `answer.js` — the API / MCP core: claim → `{state, hits, near, seed}` and ref id → reference + live check, built on `vehicle.js` `claimCheck` / `liveCheck` (no second matcher). Also the HTTP + MCP (JSON-RPC) handling.
- `functions/api/check.js`, `functions/api/ref.js`, `functions/mcp.js` — Cloudflare Pages Functions, thin wrappers over `answer.js`: `GET /api/check?claim=`, `GET /api/ref?id=`, remote MCP at `/mcp` (2026-07-28 and the `initialize` versions back to 2024-11-05).
- `functions/_middleware.js` → `ratelimit.js` — rate limit on every Pages Function: 60 requests / minute per client IP, the 61st answers 429 (JSON body, `Retry-After`). Two layers: in memory per isolate + a Cache API count per Cloudflare colo shared across isolates. Ported from OpenCanon `surfaces/ratelimit.js`.
- Registry status line (STATUS card): OpenVehicle's own entry in the Dawn product registry, read live through the shared OpenCanon client (`import('https://opencanon.dawnstudio.app/v1/canon.mjs')`, `read('registry')` + `product()`); no copy of the client lives here. Unreachable is shown with a retry, never a stale status.
- `llms.txt` — how an AI uses OpenVehicle (API, MCP, data) and its sibling DawnSci (numbers).
- `smoke.js` — `node smoke.js <base-url> [sha]`: live smoke of a deployed API + MCP (CI after every push, against that push's preview or production).
- `smoke-mcp.mjs` — `node smoke-mcp.mjs <base-url> [sha]`: the deployed MCP server checked with both official SDK clients; the install line is in the file.
- `build-refs.js` — the generator: `node build-refs.js` reads https://dawnstudio.app/canon and writes `refs.json` + the page's generated blocks; `--check` only reports; `--canon <file>` reads a saved page.
- `sections.json` — OpenVehicle's own naming per canon heading: ref id, English title, English gloss (with the fingerprint of the text it translates). Never canon values.
- `refs.json` — the reference registry (also the machine-readable API at `/refs.json`).
- `scripts/build-icons.js` — draws the installable app icons (regular + maskable); `test-icons.js` checks the committed pixels: one field to the edge, mark inside the crop circle.
- `test.js` — `node test.js` (CI on every push). `OFFLINE=1 node test.js` skips the live canon check.
- Daily CI refresh: runs the generator against live canon, then the full tests, and commits any recorded corrections.

## Rules the tests enforce
- Every ref: `dawn.<area>.<name>` id, truth label, verbatim value, canon source + section, resolve-back link to the same canon page, date taken, corrections list.
- One ref per section of the public canon page, generated from the page; a new section with no id in `sections.json` fails the build (a person names it).
- The value must match the live canon page today. When canon changes a text, the generator records `{date, kind, old, note}` in `corrections` and quotes the new text; until the refresh runs, the page shows canon's new text live with the pending correction — canon wins.
- A section that leaves canon is kept as `withdrawn` so citations still resolve.
- A gloss is only served while it translates the exact quoted text.
- The generated card and list on the page match `refs.json` (no drift), and STATUS tells the truth (its count == active refs).

- Claim check: a ref matches only on ≥ 2 shared informative words (≥ 30 % of the claim's weight) or ≥ 4; one shared word is 未有收錄, never a guess (fixture claims: hit / near-miss / no-match). Every active ref is found by its own opening words.

Cite a fact: `https://openvehicle.dawnstudio.app/?ref=dawn.canon.gate-ratchet`
Check a claim: `https://openvehicle.dawnstudio.app/?claim=學校係完全免費`
For AIs: `GET https://openvehicle.dawnstudio.app/api/check?claim=…` · `GET /api/ref?id=…` · MCP `https://openvehicle.dawnstudio.app/mcp` · [llms.txt](https://openvehicle.dawnstudio.app/llms.txt)
