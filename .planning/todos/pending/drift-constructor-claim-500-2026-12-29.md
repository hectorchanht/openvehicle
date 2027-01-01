# A claim containing "constructors" answers HTTP 500 on production (high)
Source: .planning/audits/drift-2026-12-29.md F1. Evidence: vehicle.js:292, :215, :261; probe test-rules.js:53.
Do: use Object.create(null) for every word map in vehicle.js; turn the KNOWN BUG probe into a counted check.
Done when: /api/check?live=0&claim=constructors%20build%20schools answers 200 JSON and the exact word "constructor" is matched like any other word.
