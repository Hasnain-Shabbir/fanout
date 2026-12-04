---
name: refactoring
description: How to refactor safely in this repo: behaviour-preserving steps, small commits, what to run after each step. Use when moving, splitting, renaming or restructuring code, or when asked to clean up a large file.
---

# Refactoring

A refactor changes structure, never behaviour. If you find a bug on the way, note it and fix it in a separate commit.

## Procedure
1. **Pin behaviour first.** Know which tests cover the code. If none do and the code is risky, add a characterisation test before moving anything.
2. **One kind of change per commit:** a move, a rename, an extraction, or a logic change. Never two. Use `git mv` so history follows.
3. **Small steps, always green.** After each step run `npm run typecheck`, `npm test`, `npm run build`. Do not stack five broken steps and fix them at the end.
4. **Mechanical when possible.** For large moves, script the slicing and let `tsc` list what is missing; do not retype code by hand.
5. **Prove equivalence.** Examples that worked here: the set of IPC channels before and after is identical; split CSS files concatenate to the old file ignoring blank lines; the hook call order stays the same.
6. **End of a UI or main-process refactor:** `npm run e2e` and report the real pass and fail counts.

## Rules that stay true during a refactor
- Reuse before writing: grep for an existing helper, and move shared code to `shared/` or `lib/` instead of copying.
- Keep the security rules intact (`knownWorktree()`, `handle()`, `limited()`). A refactor that drops one is a bug.
- Files at or under 400 lines (`file-size` skill).
- Update `ARCHITECTURE.md` and the layout line in `CLAUDE.md` when paths move.
- Commit as `refactor(scope): message`; state "no behaviour change" in the body only if you verified it.
