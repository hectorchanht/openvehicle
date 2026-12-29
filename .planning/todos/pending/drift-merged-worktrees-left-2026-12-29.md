# Ten merged worktrees remain and .claude/ is not ignored (low)
Source: .planning/audits/drift-2026-12-29.md F12. Evidence: git worktree list; no .gitignore.
Do: read the 3 uncommitted changes in design-lint-t3-t7 first (keep or ask); check each is clean and unused by a live session, then remove it; ignore .claude/worktrees/.
Done when: only live worktrees are listed and git status is clean.
