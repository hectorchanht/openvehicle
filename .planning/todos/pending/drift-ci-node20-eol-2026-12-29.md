# CI tests run on Node 20, end of life since 2026-04-30 (medium)
Source: .planning/audits/drift-2026-12-29.md F5. Evidence: .github/workflows/test.yml:16,31,49; dawn-publish.yml:18 uses 24.
Do: move all three jobs to Node 24.
Done when: no workflow uses an end-of-life Node and CI is green.
