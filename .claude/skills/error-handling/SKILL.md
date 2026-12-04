---
name: error-handling
description: How errors are produced, carried and shown in this app. Use when writing a handler, a reader of files or sessions, a fetch or spawn, a React effect that calls window.api, or any code that can fail.
---

# Error handling

## Main process
- IPC handlers throw plain `Error` with a message a user can act on. `handle()` turns it into `{ok:false,error}` and preload rethrows it, so the real git stderr or validation text reaches the UI. Do not catch just to rewrite it into something vaguer.
- Readers of data we do not own (`claude/sessions.ts`, config, hook events) never throw: bad input becomes a safe fallback (`(unreadable session)`, defaults in `normalize()`), bounded in memory.
- A corrupt config is renamed to `config.json.corrupt-<time>` and a fresh one is written. Hand-edited junk goes through `sanitizeSettings`, never straight into the app.
- Process-level guards in `index.ts` (EPIPE, uncaughtException, unhandledRejection) log the message only. Do not add logging that includes terminal text, prompts or paths from users' sessions.
- Child processes: `limited()` retries EAGAIN/EMFILE. Anything else fails fast with the stderr text.

## Renderer
- Every `window.api.*` call either handles its rejection or is deliberately fire-and-forget with a comment saying why (`.catch(() => undefined)` on polling).
- User-visible failures go through `showError` (a toast). Background polling failures are silent: a failed worktree refresh keeps the last good list; the next poll retries.
- Never leave a state stuck in "loading": use `finally`.
- A pane that has no pty (diff, reply, files, group files) must not call `pty:*`.

## Writing a new failure path
1. Decide who can act on it (user, retry, nobody). 2. Make the message say what to do. 3. Test the bad input, not only the good one. 4. Check nothing sensitive reaches a log.
