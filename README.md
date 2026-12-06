# OpenVehicle

OpenVehicle — the canon's reference rails: citable facts and fact-check for everyone.

Live: https://openvehicle.dawnstudio.app/ · Founding brief: [docs/FOUNDING-BRIEF.md](docs/FOUNDING-BRIEF.md)

## Files
- `index.html` — the page (EN / 繁中), including the reference card.
- `vehicle.js` — core: validates refs, builds citation URLs, checks a ref against the live canon page. No build, no dependencies.
- `refs.json` — the reference registry (also the machine-readable API at `/refs.json`).
- `test.js` — `node test.js` (CI on every push and daily). `OFFLINE=1 node test.js` skips the live canon check.

## Rules the tests enforce
- Every ref: `dawn.<area>.<name>` id, truth label, verbatim value, canon source + section, resolve-back link to the same canon page, date taken, corrections list.
- The value must match the live canon page today; if canon changed, the test fails and the page shows "canon has changed" — canon wins.
- The pre-rendered card on the page matches `refs.json` (no drift), and STATUS tells the truth.

Cite a fact: `https://openvehicle.dawnstudio.app/?ref=dawn.canon.gate-ratchet`
