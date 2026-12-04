---
name: file-size
description: Keep every source file at or under 400 lines. Use when creating or editing a .ts, .tsx, .css, .mjs or test file, when a file is growing past ~350 lines, or when `npm test` fails on check-max-lines.
---

# File size: 400 lines, enforced

`scripts/check-max-lines.mjs` runs first in `npm test` and fails on any tracked `.ts`, `.tsx`, `.css`, `.mjs`, `.js` file over 400 lines (docs, JSON, SVG and lockfiles are exempt). Tests count.

## While you work
- At ~350 lines, split **before** adding more. Never cut a function in half to dodge the limit.
- Split by responsibility, then move the pieces unchanged. Do not mix a move with a logic change in one commit.

## Where the pieces go
| Growing thing | Split into |
|---|---|
| Component with state and a big render | A hook in `renderer/src/app/hooks/` or the feature folder, and child components in `features/<name>/` |
| Many IPC handlers | One `main/ipc/<domain>.ts` per domain, registered from `ipc/index.ts` |
| Pure logic inside a component or handler | `shared/` (main + renderer) or `renderer/src/lib/` (renderer only), with a test next to it |
| CSS | A new file in `renderer/src/styles/`, added to `styles/index.css` in cascade order |
| A long test file | One file per behaviour group; share fixtures in `__fixtures__/` |

## Checks after a split
`npm run typecheck`, `npm test` (includes the size check), `npm run build`. Run `npm run e2e` once at the end of a UI or main-process split.
