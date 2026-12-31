# Architecture

Fanout (repo `fanout`) is an Electron app (main + sandboxed renderer) whose product is the real `claude` CLI running in a pty per terminal tab, grouped by git worktree. A project can also be used through a chat tab, which runs the same `claude` through the Agent SDK. The app makes no direct Claude API calls, and its only network access is the opt-in update check. State of record: **git** for worktrees, **Claude's own files** (read-only) for session history, and one JSON file for the app's own settings.

```
renderer (React, sandboxed, no Node) --window.api--> preload --ipcRenderer--> main (Node) --> git / node-pty / fs
```

## Modules

| Path | Responsibility |
|---|---|
| `src/main/index.ts` | Bootstrap only: crash guards, data dir, then `initServices()`, `registerIpc()`, menu, window |
| `src/main/app/` | `state.ts` (the shared `ctx`: window, store, ptys, status...), `services.ts` (creates them once), `window.ts`, `menu.ts`, `badge.ts`, `hookEvents.ts`, `quit.ts` |
| `src/main/ipc/` | **All IPC handlers**, one file per domain (`projects`, `git`, `claude`, `pty`, `editor`, `files`, `settings`, `groups`, `groupFiles`, `workspaces`, `diff`, `servers`, `hooks`, `chat`), registered from `index.ts`. `handle.ts` is the `{ok,error}` wrapper, `guards.ts` has `knownWorktree()` path validation |
| `src/main/update/check.ts` | The opt-in update check: one GET for the latest release tag, bounded, no identifiers (tests inject `fetch`) |
| `src/main/tools/resolve.ts` | Tool resolution via the login shell (`resolveTool`, `checkTools`, `run`) |
| `src/main/git/git.ts` | The only code that runs git: `execFile('git', args[])`, never a shell string. Worktree list/add/remove, branch info, `status --porcelain=v2` (with `--no-optional-locks`). Rejects refs starting with `-`, passes paths after `--` |
| `src/main/pty/PtyManager.ts` | Spawns `$SHELL -l -i` in a node-pty per terminal, then types the start line (`exec claude …`, or the post-create command) once the shell is quiet. Resize/write/kill, `killAll` on quit |
| `src/main/chat/` | Chat tabs: `ChatManager.ts` (one Agent SDK query per tab, pending permissions), `normalize.ts` (SDK messages → `shared/chat.ts` events), `describe.ts` (tool summaries), `allowStore.ts` (the saved "Always allow" list). `tools/shellEnv.ts` reads the login-shell environment for it |
| `src/main/claude/command.ts` | `shQuote`, `buildClaudeCommand` (every arg quoted, `exec claude …`), `buildPostCreateInput` (single line, typed as-is) |
| `src/main/claude/sessions.ts` | Read-only reader for `~/.claude/projects` (see below). Pure Node |
| `src/main/claude/accounts.ts` | A project's account → `CLAUDE_CONFIG_DIR` and its sessions folder (`shared/accounts.ts` validates the list) |
| `src/main/status/status.ts` | Pure status heuristics (see below). `service.ts` is the timer wrapper |
| `src/main/notify/notify.ts` | macOS notifications (`project / worktree` text only) and dock badge |
| `src/main/notify/tray.ts` | menu-bar icon: needs-input count and a jump list (`project / worktree` text only) |
| `src/main/config/store.ts` | `ConfigStore`: load + `normalize()` (settings pass through `sanitizeSettings`), atomic write (`update`), corrupt-file backup |
| `src/main/links/links.ts` | `isInside` (pure) and `resolveInsideWorktree` (realpath containment check) for clickable file links |
| `src/main/hooks/events.ts` | Pure: hook event line format, `parseEventLine`, `EventStream` (partial lines, size cap), and the text of the hook script |
| `src/main/hooks/files.ts` | fs side of hooks: `hookPaths`, `ensureHookScript`, `read/writeSettingsFile` (atomic, symlink-refusing), `EventsWatcher` (fs.watch tail, no timer) |
| `src/main/pty/killer.ts` | Pure kill escalation (SIGHUP then SIGKILL) and bounded shutdown wait used by `PtyManager` and quit |
| `src/main/workspace/workspace.ts` | `.code-workspace` target checks and the no-clobber atomic write |
| `src/shared/hooksConfig.ts` | Pure: plan install/remove of our hook entries in `settings.local.json` (merge, diff, digest) |
| `src/shared/workspace.ts` | Pure: workspace name validation and file content |
| `src/renderer/src/features/diff/ChangesView.tsx` + `lib/diff.ts` | The read-only diff tab (file list + unified/split patch); `lib/diff.ts` is the pure unified-diff parser / side-by-side pairing (tests alongside) |
| `src/renderer/src/lib/panes.ts` | Pure tiled layout: binary split tree, per-pane tab lists, rects/dividers, grid tiling, resize (tests in `panes.test.ts`) |
| `src/renderer/src/components/ui/primitives.tsx` | UI kit: lucide `Ico` (outline/filled), `IconButton`, `StatusMark`, `PopMenu`, per-project tint |
| `src/main/worktree/envCopy.ts` | Plain-fs copy of `.env*` files from the main checkout into a new worktree (`COPYFILE_EXCL`, no symlinks) |
| `src/shared/types.ts` | Types shared by main/preload/renderer, `DEFAULT_SETTINGS` |
| `src/shared/settingsValidation.ts` | Pure validation/clamping of settings and the per-project post-create command (used by renderer for inline errors and by main as the authority) |
| `src/shared/cleanCopy.ts` | Pure "copy clean": unwrap hard-wrapped lines, strip indent/box borders, keep code fences/lists (tests alongside) |
| `src/shared/keybindings.ts` | Pure: app actions + default combos, combo parsing (matched on `KeyboardEvent.code`), validation (Cmd required, reserved keys, no duplicates), terminal-key map and escape encoding |
| `src/shared/terminalThemes.ts` | Terminal colour presets (incl. Reading) |
| `src/main/pty/batcher.ts` | Pure: coalesces pty output per terminal (~8ms / 64KB) before it crosses IPC |
| `src/shared/copyPaths.ts` | Pure: validation of the "copy into new worktrees" list (relative, no `..`/`.git`, one `*` in the last part) |
| `src/main/worktree/copyFiles.ts` | Plain recursive copy main checkout -> new worktree: no overwrite, no symlinks, limits |
| `src/main/servers/servers.ts` | Pure parsers + attribution of listening ports to worktrees (lsof); tests alongside |
| `src/shared/scopeImport.ts` | Pure: follow pointers (markdown links with `#anchor`, `path.md › Heading` citations), cut sections verbatim, provenance header, `SCOPE-INDEX.md`; tests alongside |
| `src/shared/groupTemplates.ts` | Pure: group slug rules and the starter files (`GROUP.md`, brief, implemented design, contract, log, ADR readme) |
| `src/main/groups/scope.ts`, `folder.ts` | fs side of the scope import (read-only on the reference) and of the group folder |
| `src/renderer/src/features/groups/GroupsDialog.tsx` | Create/manage groups, choose the scope folder, add files, import, "changed since copied" |
| `src/shared/links.ts` | Pure parser for `path`, `path:line`, `path:line:col` in a terminal line; `gotoArg` for `code -g` |
| `src/shared/tools.ts` | `ToolStatus`, per-tool install advice, `parseCommandV` |
| `src/preload/index.ts` | The only bridge: `window.api`, one explicit function per channel |
| `src/renderer/src/app/` | `App.tsx` (composition root), `hooks/` (state, data polling, terminals, project actions, panes/groups, shortcuts: each receives the model built so far), `model.ts` (`buildModel`, `AppModel`), `Dialogs.tsx`, shared `types.ts` / `helpers.ts` |
| `src/renderer/src/features/` | One folder per feature: `sidebar`, `panes` (`MainArea`, `PaneHead`), `terminal`, `files`, `diff`, `reply`, `groups`, `servers`, `workspaces`, `worktrees`, `projects`, `settings`, `hooks`, `quickswitch` |
| `src/renderer/src/features/terminal/TerminalView.tsx` | One xterm.js per pty, kept mounted (hidden) while another worktree is shown; file-link provider; live font/scrollback/blink |
| `src/renderer/src/lib/` | Pure helpers with tests: fuzzy ranking, shortcut mapping, sidebar tree |
| `e2e/` | Playwright-for-Electron flows (see CONTRIBUTING.md), run against throwaway repos and dirs |

## IPC contract

All `invoke` channels go through `handle()` in main and resolve to `{ ok: true, value } | { ok: false, error }` (preload unwraps and throws `Error(error)`, so the real git/stderr/validation text reaches the UI). Any channel taking a worktree path calls `knownWorktree(projectId, path)` first: the path must be in `git worktree list` of a known project.

Renderer → main, request/response:

| Channel | Args → result | Notes |
|---|---|---|
| `config:get` | → `{config, warning?}` | `warning` set when a corrupt config was backed up |
| `ui:setCollapsed` / `ui:setSidebarHidden` | id, bool | persisted UI state |
| `ui:setActive` | projectId\|null, path\|null | validated; used to skip notifications for the visible worktree |
| `projects:add` | → `{project}` \| `{needsInit: dir}` \| null | native folder picker; a repo is added, a plain folder is remembered in main (never home or `/`) |
| `projects:initRepo` | → Project | no args: initialises only the folder `projects:add` just returned as `needsInit`, once, after the renderer confirmed (`git init -b main` + empty initial commit, no files added) |
| `projects:remove` / `projects:setMuted` / `projects:setGroup` | | remove never touches files |
| `projects:rename` / `projects:setWorktreeName` / `projects:setSessionName` | `(id, name)` / `(id, path, name\|null)` / `(id, sessionId, name\|null)` | display names only (single line, <= 60 chars); worktree path checked with `knownWorktree()`, session id must be a UUID; nothing on disk, in git or under `~/.claude` is renamed |
| `projects:setSetup` | id, `{postCreateCommand, copyEnv, copyPaths?, model?}` | post-create command validated (single line, no control chars); `model` via `validateModel` (alias or id, never flag-like). `pty:create` also takes a one-off `model` (Claude tabs only, re-validated); either becomes `--model <name>` quoted by `buildClaudeCommand` |
| `git:worktrees` / `git:statuses` / `git:branches` | projectId → … | statuses poll uses `--no-optional-locks` |
| `groups:create` / `groups:update` | `{name, members[{projectId, worktreePath, role}]}` | 1-4 members, each checked with `knownWorktree()`; folder `<data>/groups/<slug>` derived in main from a validated slug and scaffolded (never overwrites) |
| `groups:remove` | id, deleteFolder | forgets the group; the folder is deleted only when asked (never through a symlink) |
| `groups:chooseReference` / `groups:pickScope` / `groups:removeScopeEntry` | id [, rel] | native dialogs only; entries must be `.md` files inside the realpath of the reference folder and are stored relative |
| `groups:importScope` | id → `{entries, slices, tokens, unresolved[], truncated}` | reads the reference (containment, size caps), writes only `<group>/scope/` (built aside, then swapped) |
| `groups:scopeStatus` | id → per-item `same/changed/missing` or null | compares hashes with the originals; modifies nothing |
| `groups:prompt` | id, action, from worktree path [, to worktree path] → `{text, target}` | single-line pointer text built in main from the group's config (folder, roles); the renderer only puts it in a session's input box, never sends it |
| `pty:create` + `groupId` | | Claude tabs only; main checks the worktree is a member and builds `--add-dir <group folder>` + the role pointer itself (the renderer sends only the id) |
| `groups:keepAdrs` | id → `{dir, copied[], skipped[]}` or null | copies `decisions/*.md` (not the README) into a folder chosen in a native dialog; `COPYFILE_EXCL`, regular files only |
| `groups:files` / `groups:fileRead` / `groups:fileWrite` / `groups:fileCreate` / `groups:fileDelete` | id (+ relative path, content, loaded mtime) | text files inside the group folder only (`groups/files.ts`): no symlinks, atomic save, refused if the file changed since it was read (unless forced); `GROUP.md` and `scope/` are read-only |
| `groups:open` | id, `finder`\|`editor` | opens the group folder; path derived in main |
| `diff:summary` | projectId, worktree path, mode (`changes`\|`branch`) → `{files[], baseLabel, from, truncated}` | read-only `git diff` (`--no-optional-locks`); `changes` = working tree vs HEAD + untracked, `branch` = vs merge-base with the default branch; capped at 500 files |
| `diff:file` | projectId, worktree path, mode, file path → `{patch, binary, truncated}` | the file must be in the recomputed change list (never a raw renderer path); patch capped at 1 MB |
| `review:summary` | projectId, worktree path, mode → the `diff:summary` result with `sig` and `reviewed` per file | signature = status + `git hash-object` of the working file; links and folders are not read |
| `flows:get` | projectId, worktree path, mode → `FlowView` or null | the saved flows against the current changes (`stale` when they differ) |
| `flows:build` | projectId, worktree path, mode → `FlowView` | one `claude -p` with no tools or customisations; names and capped diffs on stdin; only listed paths kept; saved in the config |
| `review:mark` | projectId, worktree path, mode, file, sig, reviewed | the file must be in the recomputed change list, and marking is refused if its signature changed since it was read; stored in the config |
| `servers:list` | projectId, `fresh?` → `{[worktreePath]: {pid, command, port}[]}` | passive: `lsof` TCP listeners whose process cwd is inside a worktree of the project; cached ~4s; polled with the git poll (expanded projects, visible window, >= 5s, once a minute while unfocused); `fresh: true` (Servers dialog open/refresh) skips the cache |
| `claude:usage` | projectId, worktreePath → `SessionUsage \| null` | read-only: token counts (numbers only, never text) of the newest assistant reply in the worktree's newest session; bounded 1 MB tail read in `claude/sessions.ts`; window size (200k/1M) is an estimate. Status-bar chip refreshes on selection/status change, no timer |
| `claude:context` | projectId, worktreePath, sessionId → `ContextReport` | the real `/context` breakdown: runs the user's own `claude -p /context --resume <id> --no-session-persistence` (read-only, nothing saved, no model call) via the login shell under the spawn cap, only when the user clicks the ctx chip or Refresh; the id must be a session of that worktree. Parsed by `shared/contextReport.ts`; text never logged |
| `search:find` / `search:replace` | projectId, path, query, replacement, files with mtime | `knownWorktree()`, query validated (`shared/search.ts`), reads and writes through `worktree/editFile.ts`, per-file time limit, unchanged mtime to write |
| `files:list` | projectId, worktreePath → `FileList` | read-only: `git ls-files --cached --others --exclude-standard` (no ignored/node_modules), capped at 30000 paths, plus empty folders (`dirs`) and the status of changed paths from the diff list. The editor reads and saves through `files:read`/`files:write`; `link:open` hands a file to VS Code |
| `files:read` | projectId, worktreePath, relPath → `{content, mtimeMs}` | one existing text file inside the worktree (`resolveInsideWorktree`, no `.git`, ≤1 MB, not binary) for the Files pane editor |
| `files:write` | projectId, worktreePath, relPath, content, mtimeMs, force? → new `mtimeMs` | atomic overwrite of that file; refused with `CHANGED_ON_DISK` if the mtime moved since the read unless `force`; never creates files |
| `files:createFile` / `files:createFolder` | projectId, worktreePath, relPath, content? → void | new entry inside the worktree (`worktree/fileOps.ts`: no `.git`, no linked folders, never overwrites; missing parents are made) |
| `files:rename` | projectId, worktreePath, from, to → void | rename or move; never overwrites (a letter-case change is allowed); refused into itself or for a folder holding a repository |
| `files:duplicate` | projectId, worktreePath, relPath → new relPath | copy beside the original as "name copy"; bounded, `.git` skipped, links copied as links |
| `files:trash` | projectId, worktreePath, relPath → void | `shell.trashItem` only; refused for a folder holding a repository |
| `files:reveal` | projectId, worktreePath, relPath → void | shows the entry in Finder |
| `session:take` | → `{screen, screens}` or null | the last screens, once per app run; null when `reopenOnLaunch` is off |
| `session:save` | `{screen, screens}` | each screen validated like a workspace, invalid ones dropped; stored in `config.lastSession` |
| `workspaces:save` | `{name, tabs, tree, panes, focus, collapsed, sidebarW?, appTheme?}` → `SavedWorkspace` | validates strictly (`shared/workspaces.ts`), sets id/time in main, overwrites a workspace of the same name, max 30. Stored in `config.workspaces` (additive). Holds no commands or text; opening a tab goes through `pty:create` |
| `workspaces:delete` | id → void | removes one saved workspace |
| `pty:create` `newSessionId?` | uuid | Claude tabs only, not with resume/continue: starts the conversation under that id (`claude --session-id`) so a saved workspace can `--resume` it |
| `servers:open` / `servers:stop` | projectId, worktree path, port / pid | `knownWorktree()` + a fresh scan: only a port/pid currently attributed to that worktree is opened (`http://localhost:<port>`) / sent SIGTERM |
| `worktree:copyCandidates` | projectId → `{name, dir}[]` | read-only: top-level untracked/ignored names of the main checkout (suggestions for "copy into new worktrees") |
| `worktree:copyLocal` | projectId, path → `{count, truncated}` | the same copy into an existing linked worktree (`knownWorktree()`), never overwrites |
| `git:addWorktree` | projectId, input → `{path, envCopied, envWarning?}` | optional copy of the project's `copyPaths` (default `.env*`, `.claude`, `.agents`, `CLAUDE.local.md`) in main, list read from config; records the path as "created in this app" |
| `git:checkWorktreeName` | projectId, name → NameConflict \| null | read-only: is the target folder taken (live worktree on which branch / folder gone but registered / other folder), plus a free `name-N` suggestion |
| `git:pruneWorktrees` | projectId → void | `git worktree prune` after the renderer's confirm; drops only records whose folders are gone |
| `cleanup:list` / `cleanup:remove` | none / targets with token, deleteBranch | list is read-only; remove uses `knownWorktree()`, refuses main, locked and nested, and only removes what still matches its token |
| `git:removeWorktree` | projectId, `{path, force, deleteBranch}` | validated; kills that worktree's ptys |
| `claude:sessions` | projectId, path → SessionMeta[] | read-only |
| `claude:latestReply` | projectId, path → LatestReply \| null | read-only; newest reply (assistant text since the last prompt) from the tail of the newest session file, shown as markdown in the Reply tab |
| `pty:create` | `{projectId, worktreePath, kind, cols, rows, session?, postCreate?}` → ptyId | `postCreate` only for shell tabs, only for a worktree created in this app this session, one-shot; the command is read from config in main, never taken from the renderer |
| `chat:start` | projectId, path, model? → chat id | `knownWorktree()`; account and binary decided in main; nothing runs a turn until the first message |
| `chat:commands` | chat id → commands and models | what the live session reports; feeds the composer's `/` menu |
| `chat:resume` | projectId, path, session id | `knownWorktree()`, id must be one `listSessions` lists for it; returns the new chat id and the past messages (`chat/history.ts`, bounded, never stored) |
| `chat:send` / `chat:answer` / `chat:interrupt` / `chat:setMode` / `chat:close` | chat id, … | prompt length, images (`shared/chatImages.ts`: type, magic bytes, size, count), answer shape and mode validated; events come back on `chat:event` (id, `ChatEvent`) |
| `chat:allowed` / `chat:forget` | projectId, (kind, value) → `ChatAllow` | the project's saved "Always allow" list (`shared/chatAllow.ts`); forget removes one entry and re-applies the list to running chats |
| `speech:available` / `speech:start` / `speech:stop` / `speech:cancel` | chat id | voice input: the chat must be open; helper and arguments fixed in main. Events come back on `speech:event` (chat id, `SpeechEvent`) |
| `limits:get` / `limits:continue` | account name ('' = default) → `LimitState` | plan limits; folder and binary decided in main, no prompt sent. Changes come on `limits:update` |
| `editor:open` | projectId, path | `editorCmd` resolved through the login shell; falls back to `open -a "Visual Studio Code"` |
| `editor:openProject` | projectId | writes `<data>/workspaces/<project>-all-worktrees.code-workspace` (folders = git's worktree list; app-managed, rewritten atomically) and opens it with the editor; a single-worktree project just opens the folder |
| `link:check` | projectId, path, candidates[] → boolean[] | which candidates are real files inside the worktree |
| `link:open` | projectId, path, `{path, line?, col?}` | re-validates containment, then `code -g real:line:col`; rejects with "not inside this worktree" |
| `link:resolve` | projectId, path, raw → string | same containment check; returns the worktree-relative path for the Files tab (the default click target, `Settings.fileLinks`) |
| `settings:save` | partial settings → full Settings | re-validated/clamped in main; any invalid field rejects the whole save (nothing written) |
| `tools:check` | → ToolStatus[] | git, claude, editor via `$SHELL -l -i -c 'command -v "$1"'` (fixed script, command passed as `$1`) |
| `notify:test` | → NotifyTestResult | shows a test notification; reports shown / failed (macOS's reason) / no answer within 4 s / unsupported |
| `notify:lastError` | → string \| null | macOS's reason for the last refused notification (never terminal text) |
| `notify:previewSound` | name → void | plays `/System/Library/Sounds/<name>.aiff` with `afplay` under `limited()`; name must be in the fixed list (`shared/notifications.ts`) |
| `update:check` | → `{status:'available'|'current'|'error', latest?, error?}` | The app's only network request: one GET for the latest release tag (`main/update/check.ts`). Only on a user click here; the opt-in daily check is `app/updates.ts`. |
| `update:openReleases` | → void | Opens the fixed releases URL (`shared/version.ts`) in the browser |
| `hooks:preview` | projectId, mode (`install`\|`remove`) → `{scriptPath, scriptText, eventsPath, events, items[]}` | per non-prunable worktree (git's list): state, unified diff, digest of the file as read; nothing is written |
| `hooks:apply` | projectId, mode, `[{path, digest}]` → `{written, unchanged, errors}` | `knownWorktree()` per path, re-reads and refuses if the digest changed since the preview, replans, writes `<worktree>/.claude/settings.local.json` atomically; creates the hook script in the data dir on install |
| `workspace:chooseDir` | → path\|null | native folder dialog; the chosen real path is remembered as approved |
| `workspace:preview` | `{selection:[{projectId,path}], name, dir?}` → `{target, dir, isDefaultDir, exists, content, folders}` | every path through `knownWorktree()`; `dir` must be the default (`<data>/workspaces`) or one returned by `workspace:chooseDir` |
| `workspace:write` | input, overwrite → `{target}` | no-clobber unless `overwrite === true`; atomic; refuses symlinks |
| `workspace:open` | input | recomputes the target from validated input, requires the file to exist, runs the editor (`resolveTool`) with the file via `execFile` |
| `shell:reveal` | projectId, path | Finder |

Fire-and-forget (`ipcRenderer.send`): `pty:write`, `pty:resize`, `pty:kill` (ids are random pty ids; unknown ids are no-ops).

Main → renderer events: `update:available` (version string only), `pty:data`, `pty:exit`, `status:update` (full snapshot), `notify:focus`, `app:action` (menu items), `app:focus`, `app:blur`.

### Spaces
| Channel | Arguments | Result |
|---|---|---|
| `spaces:save` | id or null, `{name, color, picture, account}`, project ids | space id (creates or updates; sets exactly these projects) |
| `spaces:remove` | id | projects stay, outside any space |
| `spaces:assign` | project id, space id or null | |
| `spaces:pickPicture` | none | 64px PNG data URL of a file picked in the native dialog, or null |
| `ui:setSpace` | space id or null (All) | |

A space's `account` replaces the account of its projects (`shared/spaces.ts`). Each space has its own pane layout: the one on screen is the normal layout state, the others wait in `app/hooks/useScreens.ts`; `lib/screens.ts` moves tabs when projects change space. Terminals of hidden screens stay mounted.

## Config

`~/Library/Application Support/Fanout/config.json` (`FANOUT_DATA_DIR` overrides, tests only; copied once from the pre-rename `wt-claude` folder by `config/migrateDataDir.ts`, which never touches the old one): `{schemaVersion: 1, projects[], ui, settings}`. Writes are atomic (temp file + rename) via `ConfigStore.update`. New fields are additive and get defaults/validation in `normalize()`, so no schema bump; anything else needs a migration. A corrupt file is renamed `config.json.corrupt-<ts>` and a default is used.

## Status detection

Output heuristics are the default; opt-in Claude Code hooks take precedence for terminals that send events (see Status hooks). All in `status/status.ts`, pure, clock passed in, unit-tested.

- **Working**: the terminal produced non-echo output within `statusQuietMs` (Claude's spinner redraws while it works). Output within `statusEchoMs` of a keystroke or resize is echo/redraw, not work.
- **Needs input**: quiet, and either a real BEL arrived since the last keystroke or the last ~800 chars of ANSI-stripped output match a prompt pattern (`Do you want to proceed?`, `❯ 1. Yes`, `(y/n)`, `Esc to cancel`, …). The tail is cleared on every keystroke.
- **Idle**: quiet, neither. **Exited**: process ended.
- Only `claude` tabs can be Needs input; shell tabs never feed the worktree status, notifications or badge. A worktree shows the most urgent of its Claude tabs.
- `status/service.ts` owns the timer, which runs only while something can still change without new output, so a settled app has no timer. Thresholds are read from settings on every tick (live). Notifications: "Needs your input", and "Claude finished" after ≥ `statusMinWorkMs` of work that followed a keystroke; none for the focused, visible worktree; muted projects excluded.
- The tail is in memory only, bounded, never logged or persisted.

## Status hooks (opt-in, M4b)

**Decision (from the documented hook behavior, not a measurement against a live Claude):** hooks are more reliable than output heuristics for the cases heuristics cannot see: `PermissionRequest` fires immediately, `Stop` is an explicit end of turn, and a prose question ("which option?") has no bell or prompt pattern. They are not sufficient alone: `Stop` is not sent when you interrupt, hooks only run after the folder trust prompt is accepted, and sessions started before install have none. So heuristics stay the default and the fallback.

- **Install** (per project dialog, button ⚑): for the main checkout and every worktree git lists, merge our handlers into `<worktree>/.claude/settings.local.json` (the file Claude Code treats as local, not committed). Handler: `{type:"command", command:"'<data>/hooks/fanout-hook.sh'", async:true, timeout:5}` for `UserPromptSubmit`, `PermissionRequest`, `Notification`, `Stop`, `StopFailure`, `SessionStart`. The dialog shows the exact diff per file, nothing is written until Confirm, existing keys and other hooks are kept, invalid JSON is refused and left alone, writes are atomic and digest-checked. **Remove** deletes only entries whose command is our script. Never under `~/.claude`.
- **Script** (`<data>/hooks/fanout-hook.sh`, `/bin/sh`): reads the hook JSON from stdin, extracts only `hook_event_name`, `session_id` and `notification_type` with `sed`, validates them, and appends one line to `<data>/hooks/events.log`. No prompt, transcript or message text is read into the line, no network, always exits 0. Without `FANOUT_PTY` in its environment (not one of our terminals) it does nothing.
- **Event line** (`wtc1`): `wtc1 \t epoch \t Event \t pty-id \t session-id|- \t notification-type|- \t $CLAUDE_PROJECT_DIR`. Our ptys get `FANOUT_PTY=<id>` in their environment, which Claude Code's hooks inherit; that is how an event is tied to a terminal.
- **Validation** (`app/hookEvents.ts`, `onHookEvents`): every field is parsed strictly; the pty id must be a live claude terminal of this app, `CLAUDE_PROJECT_DIR` must resolve (realpath) to that terminal's worktree and pass `knownWorktree()` logic. Anything else (unknown pty, other path, unknown event, garbage, oversized line) is dropped and counted. An event is data and never reaches a shell, a path operation or a command.
- **Watching**: `EventsWatcher` uses `fs.watch` on the hooks dir (no polling timer), tails from the end at startup, handles truncation/rotation, compacts the file above 4MB and refuses a symlinked file. A missing or garbage file is harmless.
- **Precedence** (`classifyWithHook`): per terminal, the last status-bearing hook event wins. `idle` (Stop, StopFailure, SessionStart, idle_prompt) is idle regardless of bell/prompt text. `needs-input` (PermissionRequest, permission/elicitation notifications) holds until you type, then falls back. `working` (UserPromptSubmit) holds only while output is recent, then falls back to heuristics (so an interrupted turn does not stay "working"). Terminals without events behave exactly as before. A hooked tab shows ⚑. The service timer still stops when nothing can change (an idle or needs-input hook state needs no timer).

## Panes and tiles

The work area is a tiled layout owned by the renderer (`lib/panes.ts`, pure and tested): a binary tree of splits whose leaves are panes. Every pane has its own scrollable tab strip (any mix of Claude sessions and shells, from any worktree or project) and shows one tab. Up to 9 panes; dividers are draggable (double-click equalizes), "tile" rebuilds an even grid, tabs and worktrees can be dragged onto a pane (centre = add as tab, edge = split there). New sessions open in the **focused pane**, and the "current" worktree is derived from the terminal shown there, so there is no separate selection that can drift (that was the "new Claude lands in project 2" bug). Closing a pane moves its tabs to a neighbour and kills nothing; closing the last tab of a pane closes the pane.

Every `TerminalView` stays mounted for its whole life; the layout only changes its position (`left/top/width/height` computed from the tree, `display:none` when it is not the active tab of its pane), so no process restarts and scrollback is kept. The `ResizeObserver` + refit effect (fit addon + `pty:resize`) follows tile size changes. Nothing is persisted.

## Quit and kill

`PtyManager.kill` sends SIGHUP and escalates to SIGKILL after 1s if the process is still there (a child can ignore SIGHUP; node-pty joins a per-pty wait thread on teardown, so an unkillable child blocks Electron's quit). On quit, `before-quit` is deferred once for `PtyManager.shutdown()` (HUP, bounded wait, KILL, bounded wait) and then quits regardless. `e2e/stress-pty.mjs` is the reproduction harness (not part of `npm run e2e`).

## Session reader

`claude/sessions.ts` is the only code that touches `~/.claude` (or a project's account folder, chosen in `claude/accounts.ts`), and only `projects/`, read-only, no symlink following. Claude stores `<base>/<encoded-cwd>/<uuid>.jsonl`; the encoding (verified locally) replaces every non-`[A-Za-z0-9]` character with `-`, with narrower fallbacks also tried. For a worktree it lists up to the newest 100 files, using the first real user prompt as title (head read capped at 512 KB), a chunk-streamed approximate message count, and mtime. Bad files become `(unreadable session)`; nothing throws; nothing is logged; results are cached by mtime+size. Resume/continue commands are built only by `buildClaudeCommand`, and ids must pass `isSessionId` (UUID).

## Clickable file links

Parsing (`shared/links.ts`) is pure and only proposes candidates. xterm's link provider in `TerminalView` asks `link:check` which candidates exist; only those are underlined. Existence and containment are decided in main by `resolveInsideWorktree`: resolve against the worktree, `realpath` both, require the real target to be inside the real worktree root (so `..` and symlinks cannot escape) and to be a regular file. A click (by default) calls `link:resolve`, which repeats the check and returns the worktree-relative path; the renderer opens it in the Files tab (`files:read`, checked again). ⇧-click, or `fileLinks: 'editor'`, calls `link:open`, which repeats the check before running `code -g file:line:col`.

## Security posture

Renderer: `contextIsolation`, `sandbox`, no Node, navigation and new windows blocked. Main: git only via `execFile` arrays; no shell strings built by the app. The only shell text the app types is (a) `exec claude` + individually quoted args and (b) the user's own single-line post-create command, typed into a pty shell they can see. The app's own code makes no network calls beyond the opt-in update check, sends no telemetry, nothing written under `~/.claude`, terminal contents and prompts never logged or persisted.
