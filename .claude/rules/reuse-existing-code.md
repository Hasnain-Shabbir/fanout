# Reuse Existing Code

Before writing a helper, hook, type or component, `grep -rn` for one that already does the job and use it.

- Code used by main and renderer lives in `src/shared/` (pure, with tests). Renderer-only pure helpers live in `src/renderer/src/lib/`.
- UI icons come from lucide via `components.tsx`. File and folder type icons come from `MaterialIcon.tsx` (Material Icon Theme).
- Never copy a function into a second place; move it to the shared location and import it.
- Refactors must keep `npm test` and `npm run typecheck` green.
