# dawn-chrome.mjs breaks in a repo path with a space (low, latent)
Source: .planning/audits/drift-2026-12-29.md F7. Evidence: scripts/dawn-chrome.mjs:18; probe test-gates.js:138.
Do: use fileURLToPath(import.meta.url).
Done when: the KNOWN BUG probe is a counted check.
