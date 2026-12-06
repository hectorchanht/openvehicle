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
3. **Next** — claim check: paste a claim → canon answer with labels, or an honest 未有收錄 that is written to the ingest queue.
4. API / MCP for AIs: the same check as one call (DawnSci oracles numbers, OpenVehicle oracles facts).
5. Stable section anchors on the canon page itself (needs the dawn-studio site owner; today the resolve-back link uses a text fragment, which needs no change on their side).

## Dawn Platform Sync check
1. Shared layer: same Dawn chrome, tokens and analytics module as the fleet. The canon reader is a small local module (`vehicle.js`); OpenCanon has its own read-only reader (`canon.js`, journal source). Fold both into one shared canon reader once a third consumer appears — named, not yet done.
2. No stale copies: value is a quote, checked live; canon wins on mismatch.
3. Bridges: dawnstudio.app/canon (source), OpenCanon (sibling reader), Canon Explorer (reading room), DawnSci (numbers oracle).
4. Rebuildable: three files and a JSON; Dawn wins on owning the canon itself.

## Non-goals (v1)
No claim search, no write path, no accounts, no private canon exposure.
