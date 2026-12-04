---
name: electron-security
description: Security rules for this Electron app: IPC handlers, path and process handling, the renderer sandbox, CSP, permissions. Use when adding or changing an IPC channel, a preload function, a child-process call, a file read or write, window or navigation code, or anything that handles a path from the renderer.
---

# Electron security in Fanout

The renderer is untrusted input. Main trusts only what it validated itself. `CLAUDE.md` holds the full rule list; this is the checklist to run on every change.

## Adding or changing an IPC channel
1. Register it with `handle()` (`main/ipc/handle.ts`). It returns `{ok,error}` and refuses any sender that is not the top frame of our window showing our page (`trustedSender`). Use `trustedSender(e)` too in any `ipcMain.on`.
2. Any handler taking a worktree path calls `knownWorktree(projectId, path)` (`main/ipc/guards.ts`): the path must appear in `git worktree list` of a known project. Group handlers take a group id and derive the folder in main.
3. Validate every argument's type, length and range. Reject, never coerce silently. Settings go through `sanitizeSettings`.
4. Add the function to `preload/index.ts` explicitly (one function per channel, no generic `invoke` passthrough) and the row to the IPC table in `ARCHITECTURE.md`.
5. Add a test for the validation, and an e2e check when the channel changes behaviour.

## Processes and files
- Git only through `execFile('git', args)` in `main/git/git.ts`. Never build shell strings. Values starting with `-` are rejected, paths come after `--`.
- Every short-lived child (git, lsof, tool probes) goes through `limited()` from `main/proc/limiter.ts`.
- File access: realpath containment (`resolveInsideWorktree`), regular files only, no symlink following, atomic writes, size caps. Never write under `~/.claude`.
- Never log terminal text, prompts, or session text.

## Window and renderer
- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Do not relax them.
- Navigation is allowed only to our own page (`app/trust.ts`, compared as parsed origins, never `startsWith`).
- Web permissions are denied except `clipboard-sanitized-write`.
- No raw HTML in the renderer: markdown renders without HTML, links are inert. CSP keeps `script-src 'self'`.
- Network: none, except the opt-in update check (`main/update/check.ts`). Anything else is a rule break.
