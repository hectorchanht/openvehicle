# OpenVehicle — Founding Brief

Written 2026-12-06. Direction on record since 2026-11-21. Live home: https://openvehicle.dawnstudio.app/

## What it is
OpenVehicle is the canon's reference rails (車同軌): the standard vehicle that carries verified Dawn facts out of the school into the world — wikis, posts, classrooms, other AIs. Canon Explorer is the reading room inside; OpenVehicle is the railway out. Both read the one canon; neither forks it.

## END GOAL
A reference anyone can actually check, in their language, playful enough to use — 見者知，知者行. A Dawn fact, referenced anywhere, resolves back to canon; if canon corrects the fact, the correction travels the same rails.

## Base facts (first principles)
- **One owner per fact.** Canon owns every fact. OpenVehicle holds a pointer plus a quoted value, never a second source of truth.
- **A quote goes stale the moment canon changes.** So the value is checked against live canon on every page load and every CI run (daily schedule too). A changed or missing fact is shown as changed/missing, never as verified.
- **The public canon today is https://dawnstudio.app/canon** (天光 Canon · Canon of Canons). The private canon root stays on Hector's machines and is not reachable from a public page by design.
- **Cost:** static files on Cloudflare Pages, no server, no build, no paid API. A check is one GET to a page that already sends `access-control-allow-origin: *`.

## The reference shape
`id` (`dawn.<area>.<name>`) · `label` (truth label; v1 has `canon` only) · `title` en/zh · `value` (verbatim canon text) · `gloss` (optional translation, labelled as OpenVehicle's, not canon) · `source` {url, section, owner} · `resolve` (link back into the canon page, text-fragment anchor) · `taken` (date quoted) · `corrections` (history: `{date, kind: changed|withdrawn|restored, old, note}`; empty until canon corrects) · `withdrawn` (date a section left canon; the ref stays so citations resolve).

Citation URL: `https://openvehicle.dawnstudio.app/?ref=<id>` (URL = state). Machine read: `/refs.json`.

## Roadmap (one shippable slice at a time)
1. **Done 2026-12-06** — first reference: `dawn.canon.gate-ratchet`, citable, live-checked against canon.
2. **Done 2026-12-06** — every section of the public canon page as a reference (12; generated from the canon page by `build-refs.js`, not hand-copied), plus correction history: when canon changes a text, the ref records `{date, kind, old, note}` and quotes the new text (daily CI refresh, gated by the tests), and the citation shows the correction — live on the page even before the refresh.
3. **Done 2026-12-06** — claim check: paste a claim (`?claim=<text>`) → the canon reference(s) that speak to it, with truth label, quote, resolve-back link, live check and the exact words that matched; or an honest 未有收錄 that the visitor can file as an ingest seed (see *Write path* below).
4. **Done 2026-12-06** — API / MCP for AIs: the same check as one call (DawnSci oracles numbers, OpenVehicle oracles facts). `GET /api/check?claim=`, `GET /api/ref?id=`, remote MCP at `/mcp` (see *API / MCP* below).
5. **Next** — Stable section anchors on the canon page itself (needs the dawn-studio site owner; today the resolve-back link uses a text fragment, which needs no change on their side).

## Dawn Platform Sync check
1. Shared layer: same Dawn chrome, tokens and analytics module as the fleet. The canon reader is a small local module (`vehicle.js`); OpenCanon has its own read-only reader (`canon.js`, journal source). Fold both into one shared canon reader once a third consumer appears — named, not yet done.
2. No stale copies: value is a quote, checked live; canon wins on mismatch.
3. Bridges: dawnstudio.app/canon (source), OpenCanon (sibling reader), Canon Explorer (reading room), DawnSci (numbers oracle — named in `/llms.txt`, the MCP instructions and the `check_claim` tool description; reverse link pending on DawnSci's side).
4. Rebuildable: three files and a JSON; Dawn wins on owning the canon itself.

## Claim check (step 3) — how it decides
- **Matching is word overlap, not a model.** `claimCheck` in `vehicle.js`: Chinese cut into overlapping two-character pieces (pieces made only of function characters such as 嘅 係 唔 dropped), English into words (stop words and the names every ref shares dropped). Each piece is weighted by how rare it is across the active refs. A ref matches when it shares ≥ 2 pieces covering ≥ 30 % of the claim's weight, or ≥ 4 pieces. One shared word is a near-miss → 未有收錄; the nearest ref is named only to explain the gap, never served as the answer. No paid API, no network, deterministic, tested offline with fixture claims (hit / near-miss / no-match).
- **It finds canon's answer; it does not rule the claim.** A claim that contradicts canon still finds the canon section and shows canon's words; the reader judges.
- **Canon owns the fact.** The check reads `/refs.json` (generated from canon) and runs the same live canon check per matched ref. No copy.

## Write path (non-goal revisited, 2026-12-06)
v1 said "no write path". The 未有收錄 → ingest seed promise needs one, so this is the explicit revision:
- **Decision:** the visitor files the seed as a prefilled GitHub issue (issue form `.github/ISSUE_TEMPLATE/ingest-seed.yml`, title `[ingest seed] …`, seed JSON in the body) under **their own** GitHub account. The page also offers the seed as JSON to copy (for AIs).
- **Why:** no server, no storage, no accounts, no secrets, no cost on OpenVehicle; spam and identity are GitHub's; every seed is public and linkable. A Pages Function + KV/D1 queue was rejected for v1: it adds a stored write surface (abuse, moderation, dev/prod split) before there is any demand signal.
- **What a seed is:** a question for canon, not a fact. It enters canon only through canon's own gate, by a person. OpenVehicle never writes canon.
- **Cost of the choice:** filing needs a GitHub account. Revisit (server-side queue) when seeds become common or step 4's API needs one.

## API / MCP (step 4) — decisions, 2026-12-06
- **Surface: all three, one code path.** (a) Static recipe: `/refs.json` + `/vehicle.js` run anywhere, documented in `/llms.txt`. (b) Cloudflare Pages Functions `GET /api/check?claim=` and `GET /api/ref?id=` (CORS *, no storage, no key). (c) A remote MCP server at `/mcp` (Streamable HTTP, stateless, plain JSON responses, no SSE, no session) with tools `check_claim` and `get_reference`. All three run `answer.js`, which calls `vehicle.js` `claimCheck` / `liveCheck` — the page's own code. There is no second matcher; a test fails if `answer.js` grows one.
- **Shape:** `claim → {state: found|none, hits: [{id, label, value, resolve, cite, matched: {words, fields, terms, score, cover}, live: {state, canonNow?}}], near, seed, registry, note}`; `ref id → {state, ref, cite, live}`. `seed` (with the prefilled issue-form link) appears only for 未有收錄. `live=0` skips the live check and says `skipped`, never `match`.
- **Canon owns the fact:** the function reads this deployment's own `/refs.json` through `env.ASSETS` (the file the page reads — no bundled copy) and the live canon page for the live check. One canon read per call, shared by every hit; the edge may reuse it for 60 s (`cacheTtl`), so API traffic cannot hammer canon. Canon down → `unreachable`, registry down → HTTP 503, never a silent `none`.
- **Cost:** Cloudflare Pages Functions on the free plan (100,000 Function requests/day across the account; over the cap, calls fail — they are not billed). `_routes` from `functions/` means only `/api/*` and `/mcp` invoke a Function; the page and static files stay free and unmetered. No paid API, no storage, no secrets.
- **Dev / prod split:** Cloudflare Pages builds every branch as a preview at `<branch>.openvehicle.pages.dev`; production is `main` at openvehicle.dawnstudio.app. The CI `smoke` job (`node smoke.js <base> <sha>`) runs after every push against that push's own deployment (preview for branches, production for `main`), waits for the commit, and fails unless the deployed API answers exactly what `claimCheck` answers on the deployed `refs.json` for the fixture claims (hit / near-miss / no-match), every hit live-checks `match`, and MCP agrees. The daily refresh also smokes production. Step 4 went preview-first: branch `step4-api` was smoked green before `main`.
- **DawnSci bridge:** the MCP `initialize` instructions, the `check_claim` tool description and `/llms.txt` all name DawnSci (https://dawnsci.dawnstudio.app/) as the oracle for numbers, and the page links `/llms.txt` (`<link rel="alternate">`). The reverse link (DawnSci naming OpenVehicle for facts) lives in DawnSci's repo and is not done here — DawnSci has no `llms.txt` or API yet; its own roadmap lists the MCP server.
- **Write path unchanged:** the API stores nothing; a 未有收錄 seed is still filed by a person as a GitHub issue under their own account (`seed.file`). The server-side queue stays deferred until seeds become common.

## Non-goals (v1)
No accounts, no stored writes on OpenVehicle (the only write is a visitor-filed GitHub issue, above), no private canon exposure.
