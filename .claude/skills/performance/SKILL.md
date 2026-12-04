---
name: performance
description: Memory, CPU and responsiveness rules for this app. Use when adding a timer, poll, listener, buffer, child process, large list, or terminal feature, or when the app feels slow, uses memory, or burns CPU while idle.
---

# Performance

Targets measured on this app: idle CPU about 0.1 to 0.7% with six terminals, a few hundred MB total, memory returns after heavy output. Keep it that way.

## Rules
- **No timer without a stop condition.** Main uses one-shot `setTimeout` only. The status service re-arms only while something can still change. A new interval needs a reason it cannot be an event.
- **Polling floor 5 s**, only for expanded projects, only while the window is visible. Git calls use `--no-optional-locks`.
- **Spawn cap:** short-lived children go through `limited()` (cap 4). Never `execFile` directly in a poll path.
- **Bounded buffers:** terminal scrollback is capped, the status tail is bounded and cleared on keystrokes, file and diff reads have size caps, session readers stream in chunks.
- **Terminals stay mounted** (hidden) for every live pty, since unmounting loses scrollback. Everything else (dialogs, panes without a pty) mounts only when shown.
- **Lists:** render only visible rows (fixed-height rows). Do not re-render the sidebar on every pty chunk: output is batched in main (`pty/batcher.ts`) and status snapshots are coalesced.
- **Listeners:** every `window.api.on*` subscription returns an unsubscribe; return it from the `useEffect`.

## Measuring (never guess)
`npm run build`, then `node e2e/profile.mjs` prints memory and CPU per process with several worktrees and terminals (hidden window, throwaway repo). Compare before and after your change; idle CPU should stay near zero and memory should fall after heavy output. Do not launch the dev app to measure unless asked.
