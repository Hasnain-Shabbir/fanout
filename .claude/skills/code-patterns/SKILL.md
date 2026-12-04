---
name: code-patterns
description: The code patterns this repo uses for TypeScript, React and settings. Use when adding a setting, a hook, a component, a pure helper, a feature folder, or a renderer-to-main call, so new code looks like the existing code.
---

# Code patterns

## Pure first
Logic that can be pure is pure and tested: validation (`shared/settingsValidation.ts`), parsing (`shared/links.ts`), layout (`lib/panes.ts`), status rules (`main/status/status.ts`, clock passed in). Side effects stay in thin wrappers around it.

## Renderer
- A feature is a folder in `renderer/src/features/<name>/` with its components; shared UI is in `components/ui/`; screen-level state lives in `app/hooks/` (each hook receives the model built before it, order is fixed) and `app/model.ts`.
- Components read what they need from the `AppModel`; they do not call `window.api` in render. Calls happen in handlers and effects.
- Effects return their cleanup (unsubscribe, clearTimeout). Refs mirror state that async code reads (`termsRef`, `layoutRef`).
- Tabs without a pty (`diff`, `reply`, `files`, `gfiles`) never go to `pty:*`.

## Main
- One `main/ipc/<domain>.ts` per domain exporting `register<Domain>()`, wired in `ipc/index.ts`. Shared services are read from `ctx` (`app/state.ts`), created once in `app/services.ts`.
- Child processes via `limited()`; git only in `git/git.ts`.

## Adding a setting (all of these, in one change)
1. Field in `Settings` and `DEFAULT_SETTINGS` (`shared/types.ts`). 2. Validation in `sanitizeSettings` (clamp numbers, strict booleans) plus a test. 3. The Settings dialog (`features/settings/`: `draft.ts` and the dialog). 4. Say in the UI whether it applies live or only to new terminals. 5. If config shape changes beyond an additive field with a default, add a migration and keep `schemaVersion`.

## Adding an IPC channel
Use the `electron-security` skill's checklist: `handle()`, `knownWorktree()` for paths, explicit preload function, `ARCHITECTURE.md` IPC row, test.
