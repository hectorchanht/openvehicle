# validDate accepts 2026-02-30; MCP answers 202 to an empty batch (low)
Source: .planning/audits/drift-2026-12-29.md F7. Evidence: vehicle.js:19; answer.js:188-192; coverage-2026-12-07.md bugs 2 and 3.
Do: compare the parsed date with its input; answer -32600 to []. Or close as accepted, with the reason.
Done when: both are tested, or closed with a reason.
