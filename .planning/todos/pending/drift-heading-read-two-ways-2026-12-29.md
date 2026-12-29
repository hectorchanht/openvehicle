# A canon heading with &amp; or a double space always checks as missing (medium, latent)
Source: .planning/audits/drift-2026-12-29.md F7. Evidence: vehicle.js:87 (canonSection searches raw HTML), build-refs.js fragmentProblems; coverage-2026-12-07.md bug 1.
Do: find the section through canonSections, comparing decoded headings.
Done when: canonSection('<h2>A &amp; B</h2><p>x</p>', 'A & B') returns 'x'.
