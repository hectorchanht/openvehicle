# The daily refresh can go red on the day it records a correction (medium, by reading)
Source: .planning/audits/drift-2026-12-29.md F7. Evidence: .github/workflows/test.yml:61; coverage-2026-12-21.md bug 8.
Do: pass $(git rev-parse HEAD) to smoke.js so it waits for the new deployment.
Done when: the refresh job smokes the commit it just pushed.
