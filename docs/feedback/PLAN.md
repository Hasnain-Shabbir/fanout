# Plan for the feedback items

One section per item from [PRE_LAUNCH_FEEDBACK.md](PRE_LAUNCH_FEEDBACK.md) (IDs match). Each section records the agreed scope, behaviour, rules it touches and how it is tested. Filled in one item at a time.

## How we work

- Goal: improve the app and take it to the next level; the public launch is not the driver.
- Planning order: Part 3 of the feedback file (bugs A1–A5, quick wins B1–B5 + D1 + D3, panes C1–C3, memory E1, then the design items, the cat last).
- Cadence: plan a group of related items, build and commit it (one commit per logical change), then plan the next group. First group: the bugs A1–A5 (A3 with B5).
- First group (agreed 2026-12-18): A1 parked, A2, A3 + B5, A4 + B2, A5 + B3. Branch `fix/feedback-group-1` from `main`, one commit per change, PR into `staging`, no push without the user's OK.
- Checks: `npm test` + `npm run typecheck` every commit; e2e flows for dialog changes; `npm run package` + `codesign --verify --deep --strict` for signing. The user installs (`npm run install-local`) and confirms real notifications and sound.
- Plans live here; the feedback file stays as the record of what was said.

## A1: ⌘⇧←/→ creates a detached worktree

Status: parked, watch for it. No code change.

- Static check: nothing in the app, xterm or the local Claude CLI makes a detached worktree from ⌘⇧←/→ (xterm sends no bytes for ⌘+arrow; app shortcuts match exactly; the app's `git worktree add` always passes a branch; the CLI's local worktree path always uses a branch).
- Repro (built app, e2e harness, throwaway repo, 2026-12-17): ⌘⇧←/→ pressed in a Claude terminal (empty and with text), a shell tab, the sidebar, the quick switcher and the create dialog. `git worktree list --porcelain` unchanged, no bytes written to any pty, `git:addWorktree` never called. Not reproduced. (Playwright skips native OS key handling; no menu item uses arrows, so this is unlikely to matter.)
- Remaining suspects: a custom Terminal keys entry for ⌘⇧←/→; Claude running `git worktree add --detach` itself; an existing worktree shown as `(detached …)` during a rebase.
- If it happens again: run `git worktree list --porcelain` in the repo right away, save the output, and note which tab had focus and whether a Claude session was working.

## A2: spinner shows although Claude is not running

Status: built (`fix(status)`, `fix(renderer)` on `fix/feedback-group-1`). Watch in daily use; if it still sticks, add the "same tail redrawn" filter.

Findings (2026-12-17, pure-function checks against `status/status.ts`; app and real CLI not run):
1. Any output counts as work: `recordOutput` (status.ts:122-124) updates `lastActivityAt` for escape-only chunks too (title updates, cursor show/hide, redraws). Such output every <3 s keeps "working" forever (verified on the pure functions; whether the real CLI emits it while idle is inferred). Hooks' idle state overrides it, except after `UserPromptSubmit` + Esc (no `Stop`).
2. Shell tabs show a status dot too (Sidebar.tsx:104), so a dev server or watcher in a shell spins it; with `autoStartClaude` off a "Claude" tab is a plain shell (PtyManager.ts:71). Inferred.
3. Redraws after a resize or tab show count as work after 400 ms (verified): ~3 s of spinner, longer while dragging the window.
4. A new tab starts as "working" for 3 s (status.ts:215). Short-lived.
Ruled out: the timer stopping while "working", a stuck hook state, stale status after a tab ends.

Decisions:
- Only output with visible text (after `stripAnsi`) counts as work; unit tests for title-only, cursor-only and redraw chunks. If it still sticks in daily use, next step is ignoring output that only rewrites the same tail.
- The spinner and "needs you" mean Claude only (sidebar rows and worktree/group summaries). Shell tabs get their own quiet "running" mark.
- Output within 1.5 s of a resize or tab show is ignored; the window extends while resizing continues.
- A new Claude tab starts idle and becomes working only on real output.

## A3 + B5: notifications never arrive; sound when Claude needs you

Status: built (`build(config)`, `feat(notify)`). Needs the user's check on the installed app: a real notification arrives, the sound plays, Send test notification reports "shown".

Symptom: no notifications at all.

Findings (2026-12-17):
- The notify code is correct: conditions in services.ts:33-40, `notifyEnabled` default on, reference kept, `show()` called. Suppressed only when the window is focused and you are viewing that same worktree (status.ts:318-321).
- The installed app's signature is broken (verified): `codesign -dv /Applications/Fanout.app` gives `Signature=adhoc`, `Identifier=Electron` (not `io.github.hasnain-shabbir.fanout`), and `codesign --verify --deep --strict` fails: "code has no resources but signature indicates they must be present". `build.mac.identity` is `null`, so only the Electron binary's linker signature is present.
- Electron 45 uses `UNUserNotificationCenter`, which can refuse or drop notifications from an app with an invalid signature (general knowledge, not verified on this Mac).
- Failures are hidden: `n.on('failed', done)` (notify.ts:23) drops the error.

Decisions:
- Sign the whole bundle ad hoc with its real identifier (`build.mac.identity: "-"`), then verify with `codesign --verify --deep --strict` and a real notification. A paid Developer ID is decided later, only if the app is shared publicly.
- Settings → Notifications gets "Send test notification"; if macOS refuses, the reason is shown there with where to enable it. Only that reason is logged, never terminal text.
- B5 sounds are macOS built-in alert sounds (`/System/Library/Sounds`), picked from a fixed list validated in settings, played by main with `afplay` through `limited()`.
- B5: the app plays a short sound itself (works even when notifications are blocked), once per "needs you" event, not when you are viewing that terminal. On by default, choice of sounds. "Finished" is silent by default with its own switch.

## A4: cannot create a worktree for a branch again

Status: built with B2 (`feat(git)`, e2e `wtname.e2e.mjs`).

Reproduced with plain git (2026-12-17):
- Case 1, folder still exists: worktree `dev` on branch `dev`, then switched to another branch. Adding worktree `dev` for `dev` fails: `'…/dev' already exists`.
- Case 2, folder deleted by hand: git still lists it as `prunable` and refuses: `is a missing but already registered worktree; use 'add -f' to override, or 'prune' or 'remove' to clear`.

Decisions:
- Case 1: the create dialog checks as you type, says "A worktree folder named dev already exists (now on branch X)", and suggests a free name (`dev-2`).
- Case 2: the sidebar shows such a worktree as "missing" with a "Clean up" action that runs `git worktree prune` after the user confirms. The create dialog offers the same fix when this is the reason. The app never prunes on its own.

## A5 + B3: closing while servers run

Status: built (`feat(renderer)`, e2e `closeguard.e2e.mjs`). The prompt is one OK/Cancel confirm naming the servers; removing a worktree stops its servers first.

Cause (inferred): dev servers run inside the worktree's shell tabs, so closing the worktree ends those tabs and the servers with them.

Decision: closing a worktree, or a Claude session, while that worktree has running servers first asks "N servers are running: Stop and close / Cancel". One shared dialog for both. Servers never keep running silently after their worktree is closed.

## H2: clean-up place and "merged, you can remove this" prompt

Status: planned (built with H1, not in the first group; A4's "missing → Clean up" is in the first group).

Decisions:
- Merge detection is local git only (no network): the branch is in the default branch, or its upstream is gone after the user's own fetch (covers squash merges when GitHub deletes the branch). Shown as "Looks merged", never "PR merged". The app never fetches.
- You are told by a sidebar badge, an entry in the clean-up place, and a one-time in-app message per worktree with "Review clean-up". No macOS notification (those stay for "Claude needs you").
- One "Clean up worktrees" view (sidebar + menu) across all projects. Rows show why listed (looks merged, missing folder, unused for N days), running servers, uncommitted files, unpushed commits. Tick several and Remove: asks before stopping servers (A5 dialog), `git worktree remove`, optional branch delete only if merged. Missing worktrees get the A4 Clean up. Memory per worktree after E1.
- Worktrees with uncommitted files or unpushed commits are listed with a warning and need their own confirmation; never removed in a batch.
- When every worktree of a group looks merged, also suggest removing the group; its folder is kept unless the user asks.

## Second group (agreed 2026-12-18): B1, B4, D1, D3

Branch `feat/feedback-group-2`, stacked on `fix/feedback-group-1`. PRs are opened later, in order.

### B1: sidebar row hover clutter

Status: built (`style(renderer)`). While a worktree row is hovered, its git/server badges hide and the hover actions take their place; the counts stay in the row tooltip. Row height stays fixed.

### B4: model choice

Status: built (`feat(main)`, e2e `model.e2e.mjs`).
- Per-project default model in Project settings, and a one-off pick in the "New Claude session" menu (Default / Opus / Sonnet / Haiku).
- Adds `--model <name>` through `buildClaudeCommand` (quoted like every arg). Names: the CLI aliases `opus`, `sonnet`, `haiku`, or a custom model id checked by a strict pattern.
- Changing the model of a running session stays Claude's own `/model`. A global default stays in Settings → Claude args.

### D1: go to file

Status: built (`feat(renderer)`, e2e `gotofile.e2e.mjs`).
- ⌘P = "Go to file" in the focused worktree; the worktree switcher moves to ⌘⇧P. Both rebindable.
- Source: the Files tab's list (`files:list`, git, untracked included, ignored excluded). Fuzzy match with the existing matcher. `name:42` opens at line 42.
- Picking opens the file in that worktree's Files tab in the same pane (new tab, or the existing one).

### D3: open file links in Fanout

Status: built (`feat(main)`, link checks in `app.e2e.mjs`).
- Clicking a `path:line` link in Claude's output opens the worktree's Files tab beside the terminal (split) at that line. ⇧-click opens the external editor.
- New setting "Open file links in: Fanout / editor", default Fanout, applies live. Same `knownWorktree()` + `resolveInsideWorktree()` check before anything opens.

## E1: memory measurement (2026-12-18)

Status: measured once, read-only (`ps` RSS snapshot of the installed app with 7 Claude terminals; RSS over-counts shared pages, so treat the numbers as an upper bound). Nothing was changed.

| Owner | Processes | Memory |
|---|---|---|
| Fanout itself (main + renderer + GPU/network helpers) | 4 | about 330 MB (renderer 229 MB, main 70 MB) |
| `claude` CLIs started by Fanout | 7 | about 635 MB (40 to 170 MB each, avg 90 MB) |
| Dev servers and test runners (node) in the worktrees | 13 | about 1.1 GB (one `react-router dev` alone 540 MB at 84% CPU, a Playwright run with 4 workers about 600 MB) |

Findings:
- Servers and test runs are the biggest cost, about 3x everything Fanout itself uses, and they live outside Fanout's control today (it only shows and stops them). E2 is justified.
- Claude CLIs cost about 90 MB each; closing idle ones (H2 clean-up) saves memory, but the saving is small per session.
- Fanout's own footprint is modest. The renderer grows with open terminals (scrollback), worth a later check with many tabs.
- Decision input for E2: show memory and CPU per server in the Running strip and the Clean-up view, and offer "stop idle servers" (a server in a worktree with no live Claude and no recent output). Needs a per-pid RSS read through `limited()` `ps`, on the existing git poll, no new timer.

### E2: built (first part)

The Running strip shows memory (RSS) per server, CPU in the tooltip and the total in the header. One extra `ps -p <pids>` per scan under `limited()`, same cache, no new timer. "Stop idle servers" is not built: it needs a definition of idle (decide with H2's clean-up view).
