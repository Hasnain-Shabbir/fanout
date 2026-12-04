---
name: code-quality
description: Baseline quality bar for any change in this repo: reuse before writing, naming, comments, dead code, scope. Use when writing or editing code, before committing, or when asked to clean up or polish.
---

# Code quality

## Before writing
- `grep -rn` for an existing helper, hook, type or component first. Code used by main and renderer lives in `src/shared/` (pure, tested); renderer-only pure helpers in `renderer/src/lib/`. Never copy a function into a second place: move it to the shared location and import it.
- UI icons come from lucide through `components/ui/primitives.tsx`; file and folder type icons from `MaterialIcon.tsx`. No second icon family.
- Colours only from the theme's CSS variables (`var(--…)`), never a hex in a rule. A new colour is a new variable in every theme.

## While writing
- Names say what a thing is or does. If no honest name comes, the design is murky.
- Comment only what the code cannot say: a constraint, an invariant, a security reason, a workaround. No restating the code, no narrating the change, no section banners, no commented-out code.
- No speculative options, parameters or abstractions for needs that do not exist yet.
- Types: no `any`; narrow `unknown` at the boundary (IPC arguments, JSON files). Shared types in `shared/types.ts`.
- Keep the change to what was asked. A bug fix does not carry a refactor; a refactor does not carry a behaviour change.

## Before committing
`npm run typecheck`, `npm test`, `npm run build`. Format: `type(scope): message`, imperative, lowercase, no trailing period, about 70 characters (see `.claude/rules/commit-message.md`). One logical change per commit; stage explicit paths, never `git add -A`.
