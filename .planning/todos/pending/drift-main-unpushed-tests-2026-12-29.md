# Local main is 6 commits ahead of origin/main; seven test files never run there (medium)
Source: .planning/audits/drift-2026-12-29.md F6. Evidence: git log origin/main..main.
Do: push main (it deploys production; the commits hold tests and audit notes only), then check CI.
Done when: origin/main equals main and its test, smoke and dawn-publish runs are green.
