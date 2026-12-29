# Paths off the allowlist run a Function with no rate limit (medium)
Source: .planning/audits/drift-2026-12-29.md F2. Evidence: functions/_middleware.js:17-30; _routes.json:3; claims in README.en.md:15, ratelimit.js:2, docs/FOUNDING-BRIEF.md:51.
Do: decide: limit 404s too (limiter before publish; the vendored part comes from dawn-publish, so change it there), or accept it and correct the three claims.
Done when: code and docs agree, with a test for the chosen behaviour.
