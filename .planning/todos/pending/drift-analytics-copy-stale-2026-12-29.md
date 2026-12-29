# Inlined Dawn Analytics is 1.3.0, canonical is 1.5.0 (medium)
Source: .planning/audits/drift-2026-12-29.md F3. Evidence: index.html:657-659; `node scripts/check-inline.mjs <index.html>` in hectorchanht/dawn-analytics exits 1.
Do: re-inline the canonical file unchanged; run check-inline in CI.
Done when: check-inline exits 0 and CI fails on the next drift.
