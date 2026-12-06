# OpenVehicle

OpenVehicle — the canon's reference rails: citable facts and fact-check for everyone.

Live: https://openvehicle.dawnstudio.app/ · Founding brief: [docs/FOUNDING-BRIEF.md](docs/FOUNDING-BRIEF.md)

## Files
- `index.html` — the page (EN / 繁中): the reference card and the list of all references (both generated blocks).
- `vehicle.js` — core: reads canon sections, validates refs, applies canon changes as corrections, builds citation URLs, checks a ref against the live canon page. No dependencies.
- `build-refs.js` — the generator: `node build-refs.js` reads https://dawnstudio.app/canon and writes `refs.json` + the page's generated blocks; `--check` only reports; `--canon <file>` reads a saved page.
- `sections.json` — OpenVehicle's own naming per canon heading: ref id, English title, English gloss (with the fingerprint of the text it translates). Never canon values.
- `refs.json` — the reference registry (also the machine-readable API at `/refs.json`).
- `test.js` — `node test.js` (CI on every push). `OFFLINE=1 node test.js` skips the live canon check.
- Daily CI refresh: runs the generator against live canon, then the full tests, and commits any recorded corrections.

## Rules the tests enforce
- Every ref: `dawn.<area>.<name>` id, truth label, verbatim value, canon source + section, resolve-back link to the same canon page, date taken, corrections list.
- One ref per section of the public canon page, generated from the page; a new section with no id in `sections.json` fails the build (a person names it).
- The value must match the live canon page today. When canon changes a text, the generator records `{date, kind, old, note}` in `corrections` and quotes the new text; until the refresh runs, the page shows canon's new text live with the pending correction — canon wins.
- A section that leaves canon is kept as `withdrawn` so citations still resolve.
- A gloss is only served while it translates the exact quoted text.
- The generated card and list on the page match `refs.json` (no drift), and STATUS tells the truth (its count == active refs).

Cite a fact: `https://openvehicle.dawnstudio.app/?ref=dawn.canon.gate-ratchet`
