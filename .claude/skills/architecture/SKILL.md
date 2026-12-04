---
name: architecture
description: Module map and dependency rules for Fanout. Use when deciding where new code belongs, adding a module, changing how main, preload and renderer talk, or reviewing a structural change.
---

# Architecture

Electron app: one real `claude` CLI per git worktree in node-pty and xterm.js. The full map and IPC table are in `ARCHITECTURE.md`; keep its IPC table in sync when you add a channel.

## Layers and dependency direction
```
shared/   pure, no Electron, no DOM, no fs   <- imported by everyone
main/     Node + Electron: git, pty, fs, status, notify, update check
preload/  the only bridge: one explicit function per channel
renderer/ React UI, no Node access (contextIsolation, sandbox)
```
- `renderer` never imports from `main`; it talks to main only through `window.api`.
- `shared` imports nothing from `main` or `renderer`.
- `main` may import types from `shared`; logic used by both lives in `shared` with a test.

## Where things go
| Thing | Place |
|---|---|
| IPC handler | `main/ipc/<domain>.ts` |
| Window, menu, badge, quit, services | `main/app/` |
| Git, pty, status, sessions, groups, hooks, servers | their own folders under `main/` |
| Screen state and behaviour | `renderer/src/app/hooks/`, `app/model.ts` |
| A feature's UI | `renderer/src/features/<name>/` |
| Shared UI kit | `renderer/src/components/ui/` |
| CSS | `renderer/src/styles/<area>.css`, imported in order from `styles/index.css` |

## Principles
- One module, one reason to change. Files stay under 400 lines.
- Passive by design: no timers that cannot stop, no polling faster than 5 s, nothing runs without a user action unless it is read-only and cheap.
- Local only: no network except the opt-in update check; read-only on `~/.claude`.
- A structural decision that is hard to reverse gets a line in `ARCHITECTURE.md`, not only in a commit message.
