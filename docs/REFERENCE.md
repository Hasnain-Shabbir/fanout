# Fanout reference

The long-form reference for every feature, default and decision. Start with the [README](../README.md) for what Fanout is and how to install it, and the [user guide](USER_GUIDE.md) for a walkthrough. Module map and IPC contract: [ARCHITECTURE.md](../ARCHITECTURE.md).

## Requirements

macOS (Apple Silicon; Intel is experimental), Node 20+ (built on 24), `git`, `claude` (logged in), optionally `code` (VS Code CLI). Xcode Command Line Tools for native module rebuilds.

## Run in dev mode

```bash
npm install        # also rebuilds node-pty for Electron (postinstall)
npm run dev        # Electron + Vite with hot reload
```

## Install on your Mac (4 steps)

From the project folder:

```bash
npm install                 # 1. dependencies (also rebuilds node-pty for Electron)
npm run install-local       # 2. build the unsigned arm64 app and copy it to /Applications/Fanout.app
open /Applications/Fanout.app   # 3. launch (first run checks git, claude and your editor command)
xattr -dr com.apple.quarantine /Applications/Fanout.app   # 4. only if macOS says the app is damaged / can't be opened
```

Step 4 is the Gatekeeper workaround for unsigned apps; `install-local` already runs it for the copy it makes, so you only need it for a copy that came from elsewhere (e.g. a downloaded `.app` or `.dmg`).

Other packaging commands: `npm run package` (-> `dist/mac-arm64/Fanout.app`, no install) and `npm run package:dmg` (optional `dist/*.dmg`; a downloaded dmg/app **will** be quarantined, so use the `xattr` line above).

## Other commands

```bash
npm test           # vitest: git wrapper (throwaway repos), status heuristics, session reader (fixtures), settings validation, link parsing + containment, env copy, helpers
npm run typecheck
npm run e2e        # build, then Playwright-for-Electron flows in e2e/ (throwaway repo + temp config/sessions dirs + fake claude; never real repos, config or ~/.claude)
npm run e2e:packaged  # package, then smoke-test dist/mac-arm64/Fanout.app (set WT_APP_BIN to test another copy, e.g. /Applications)
npm run e2e:dev    # optional: drive `npm run dev` over CDP
```

## Using it

1. **+ Add project**: pick a git repo (any folder inside it works; the repo root is stored).
2. **＋** next to a project: create a worktree (new branch off a base, or an existing branch). Default location is the sibling folder `../<repo>-worktrees/<name>`.
3. Click a worktree: a terminal opens in that folder and runs `claude`. Click another and the first keeps running; click back to resume exactly where you were.
4. Hover a worktree for: Open in VS Code, Reveal in Finder, Remove. The tab bar has `＋ shell` and `＋ claude` for extra tabs. Tabs are labeled (`✻` Claude, `$` shell) and all closable with × or ⌘W.
5. Worktrees created outside the app show up on window focus or the ↻ button.
6. **▤** on a project sets a group (e.g. "SaaS setup"); projects with the same group nest under a collapsible header. **🔔** mutes that project's notifications and dock badge.

### Sessions (M3)

Under each worktree, **▸ Sessions** expands a panel (loaded on demand, refreshed on window focus, after a terminal finishes working, and with ↻):

- **New session** (`claude`), **Continue last** (`claude --continue`), and one row per past session, newest first: title (first real user prompt, 80 chars), message count, and time. Click a row to open a tab running `claude --resume <id>`; clicking a session that already has a tab just switches to it.
- Your `claudeArgs` setting comes first on every command (e.g. `claude --model opus --resume <id>`). These explicit actions start Claude even when `autoStartClaude` is off.
- **Session ended:** Claude tabs run `exec claude …` in your login shell, so when Claude exits the tab shows a bar with the exit code and **Restart** (same command; for a resumed tab, the same session), **Resume last** (`--continue`) and **Close tab**. The terminal output stays visible above the bar.
- **Where sessions come from:** `~/.claude/projects/<encoded-path>/<uuid>.jsonl`, read-only. **Verified on this machine** (directory names only): every character that is not `A-Za-z0-9` becomes `-` (`/`, `.` and also `_`; case kept), e.g. `/Users/me/.t3/wt` -> `-Users-me--t3-wt`. The reader also tries the narrower `/`-only and `/`+`.` variants. A file whose recorded `cwd` is a different real path (same encoding) is skipped.
- **Titles and counts** read only the first 512 KB of a file for the title; the message count streams the file in 256 KB chunks inspecting just the start of each line (user/assistant entries, tool results excluded), so memory stays small. The count is approximate because the format is not a public contract. A file that cannot be parsed shows `(unreadable session)`; a session with entries but no typed prompt shows `(no prompt)`; empty files are hidden. Only the newest 100 files per worktree are read; results are cached by mtime+size.
- Session text is shown in the UI only: never logged, persisted or sent anywhere. Not built: search across sessions' text (optional in the spec).
- `FANOUT_SESSIONS_DIR=/some/dir` replaces `~/.claude/projects` (tests only).

### Settings, project setup, links and first-run checks (M4a)

- **Settings** (⚙ in the sidebar footer, or ⌘,): `autoStartClaude`, `claudeArgs` (one argument per line), `editorCmd`, worktree folder, `scrollback`, `fontSize`, `cursorBlink`, the three status thresholds, `notifyEnabled`, `gitPollMs`. Numbers are clamped to the range shown under each field (git refresh never below 5 s); the editor command must match `^[A-Za-z0-9._-]+$`; the worktree folder must be an absolute path. Main re-validates every save and writes atomically (no schema bump). **Applies live:** font size, scrollback, cursor blink, thresholds, notifications, git interval, editor command, next worktree folder. **Applies to new terminals:** auto-start and claude args.
- **Post-create command** (⚙ on a project row): typed into a new **setup** shell tab inside a worktree right after you create it here, output visible. The create dialog shows the exact command first, with a checkbox to skip it. It never runs for worktrees that already existed (not when you click them, and main refuses it over IPC), only runs once per created worktree, and is read from config by main, not supplied by the renderer. It is one line (chain with `&&`), shell code the app does **not** quote: it is typed into your own login shell like anything you would type. 
- **Copy local files into new worktrees** (project settings, also a checkbox in the create dialog that shows the exact list): git only checks out tracked files, so untracked local config such as `.claude/settings.local.json`, `.agents/` or `.env*` is missing in a new worktree. The project keeps a list of paths (default `.env*`, `.claude`, `.agents`, `CLAUDE.local.md`; on unless unticked, and **Copy local files from main** in a worktree's menu does it later); the settings dialog scans the main checkout and offers its untracked/ignored top-level entries as one-click suggestions. They are copied from the main checkout with a plain file copy: folders recursively, **never overwrites** (files git already checked out stay as they are), symlinks are skipped, `.git`, `node_modules` and `.claude/worktrees` are never copied, at most 2000 files / 50 MB. `*` is allowed in the last part only (`.env*`).
- **Groups** (the layers button at the bottom of the sidebar): one feature worked on in several repos at once, e.g. "F01 Auth" with a frontend worktree and a backend worktree. A group owns a folder in the app's data folder (outside your repos, never committed) that becomes the shared memory: `GROUP.md` (who is who, the files, the one-writer-per-file rules), `BRIEF.md`, `IMPLEMENTED.md` (frontend design as built), `CONTRACT.md` (backend API), `decisions/` (ADRs, the only thing worth keeping) and `LOG.md`. **Scope import:** choose the folder where the original scope lives, add the feature file and its task files by hand, and the app follows their pointers (markdown links with an anchor, and `path.md › Heading` citations) and copies every referenced section **word for word** into the group's `scope/` folder, with a header saying where each came from, plus a `SCOPE-INDEX.md` (sections and approximate token cost) so a session reads the index first and only the slices it needs. Pointers it cannot follow are listed, not dropped. The original is only read, never changed, and Claude sessions never see it. If an original changes later, the dialog flags it and *Re-import* refreshes the copy. Removing a group keeps its folder unless you ask to delete it.
  **Open group** (button in the group dialog): starts one Claude per member, each in its own pane, titled by role. Each session is launched with `--add-dir <the group folder>` (that folder only: not the other repo, not the original scope) and a short role pointer (`--append-system-prompt`: "you are the Frontend side of F01 Auth, read GROUP.md and the scope index first, open only what you need"). The arguments are built by the app from the group's config; opening the group again shows the running sessions instead of starting duplicates. **Sidebar status:** a *Feature groups* section at the top of the sidebar lists every group with one dot (the most urgent of its sessions: needs input > working > idle), the combined uncommitted-change count, and a line per role, e.g. `Frontend working · Backend needs input` (`not running` when a member has no group session open). Only the group's own Claude sessions count, not other tabs of the same worktree. Click a group to open it (running sessions are shown, never restarted); the ⋯ on hover has Open group, Manage groups and Open folder. **The group menu** (top bar, while a group session is in front) has the handoff buttons: *Build the brief*, *Record what I implemented*, *Record the API contract*, *Record a decision (ADR)* act on the current session; *Tell <role>…* and *Hand off to <role>…* address the other side. Each shows its text first and types it into the target session's input box **without sending it**: you read it there and press Enter. The text is one line that points at group files (never file contents), so the other session reads each file once. It warns if the target is working or waiting for an answer, and tells you when the target is not open. **Keep the ADRs…** copies the decisions folder (not the README) to a folder you choose, never overwriting; everything else in a group is scratch.
- **Diff pane** (⇧⌘D, the diff button on a pane, or *View changes* in a worktree's ⋯ menu): a read-only tab, in any pane next to your terminals, showing what changed in the worktree. The left list has every changed file with its status (A/M/D/R, `U` = untracked), line counts and a filter; click one (or use ↑/↓) to see its patch with line numbers, unified or side-by-side. **Uncommitted** compares the working tree with HEAD (staged, unstaged and untracked); **Branch vs base** compares with the merge-base of the default branch, i.e. what a PR would contain, plus your uncommitted work. It refreshes when you open it, when the app regains focus and with the refresh button (no timers), the copy button copies the file's patch, and it never changes anything in the repo. One diff tab per worktree; closing it touches no terminal. Limits: 500 files listed, 1 MB per file patch, 3000 lines rendered at once (with "Show all").
- **Review** (⇧⌘R, the checklist button on a pane, or *Review changes* in a worktree's ⋯ menu): covers the window so only the changed files and the diff are left; sessions keep running and a note shows when one needs input. Files are grouped in reading order, worked out from their paths so it applies to any language: *Check first* (CI, dependencies, migrations, access rules), data and models, entry points, logic, screens, tests, docs. **J**/**K** move, **M** marks a file reviewed and moves on, **Esc** leaves. Marks are saved in Fanout's config and dropped when a file changes. Whole branch by default, or uncommitted only.
- **Dev servers per worktree:** worktree rows show the ports that servers running inside them listen on (`:3000`, `:5173`), and the status bar lists them for the current worktree (click a port to open it in your browser; the worktree's ⋯ menu also has *Open* and *Stop*). Detection is passive: the app lists TCP listeners with `lsof` and matches each process's working directory to a worktree, so it works however you started the server (this app, VS Code, anywhere). It piggybacks on the git refresh (expanded projects, visible window, never faster than 5 s). *Stop* sends SIGTERM and only to a process currently attributed to that worktree.
- **Markdown preview**: a `.md` file open in the editor has a **Preview** button (⇧⌘V) that shows it formatted, including unsaved edits. Links and images are shown as text.
- **File links**: `path`, `path:line` and `path:line:col` in terminal output become clickable when the file exists inside that terminal's worktree (symlinks and `..` cannot escape it). Click opens `code -g file:line:col` through your editor command. Paths wrapped over two terminal rows are not linked.
- **First-run checks**: on start (and from Settings > Tools > Check tools) `git`, `claude` and your editor command are looked up in your login shell; a banner per missing tool says what to install or which setting to change. No network.

### Split view, status hooks and VS Code workspaces (M4b)
- **Panes / tiles**: every pane has its own scrollable tab strip (Claude sessions and shells from any worktree). Split with the pane's ◫/▭ buttons, ⌘\ (split right, again to close the focused pane) or ⇧⌘\ (split down); drag the dividers to resize (double-click equalizes); the grid button tiles all panes evenly (up to 9). Drag a tab, a live session or a worktree onto a pane: the middle adds it as a tab, an edge splits there. New sessions always open in the focused pane's worktree. Closing a pane moves its tabs to the neighbour; nothing is restarted.
- **Reopen on launch** (Settings, on by default): the tabs and splits of every space come back. Claude tabs and chats resume their conversation (one that had nothing said yet starts new), shells start fresh without their old output, and a tab whose worktree is gone is left out with a message. A conversation switched inside a terminal (`/clear`, `/resume`) is not tracked: the tab reopens the one it started with.
- **Status hooks (opt-in)**: the ⚑ button on a project row. It shows the exact diff to each worktree's `.claude/settings.local.json` and writes only after you confirm; **Remove** takes out only our entries. Hooks make Working / Needs input exact (instant permission prompts, explicit end of turn). They apply to Claude sessions started after install, only after Claude's own folder trust prompt is accepted, and tabs fed by hooks show ⚑. Without hooks (the default) the output heuristics are used, also as fallback. The hook only appends event name, terminal id, session id, folder and time to a file in the app's data folder; no prompt or transcript text, no network. Nothing is written under `~/.claude`.
- **VS Code workspace**: the ▦ button at the bottom of the sidebar. Pick two or more worktrees, a name, and optionally a folder; the target path is shown before anything is written, an existing file is never replaced without a tick-box, and the default location is the app's own `workspaces` folder (never a repo unless you pick one). **Write & open** runs your editor command with the file.

### Voice input

In a chat, click the microphone, speak, and click again (or press Esc). The words appear in the message box after what you had typed; nothing is sent until you press Send. Typing, sending or leaving the tab ends listening.

It needs macOS 26 or later and an installed English dictation model (turning on Dictation in System Settings > Keyboard installs one). The button is hidden otherwise. Speech is recognised on your Mac by Apple's framework; Fanout never stores or sends audio. macOS asks for microphone permission the first time, and may ask again after a new build because the app is not signed with a developer certificate. Building the helper from source needs the Xcode command line tools.
### Plan limits

The status bar shows how much of the account's session (5-hour) and weekly limit is used, and any extra usage billed this month. At 98% of either, Fanout interrupts the working terminals and chats of that account (the sessions stay open), shows a banner and sends a notification. "Continue with extra usage" lets work carry on until the limit resets. Settings can turn the stop off; you are still alerted.

Fanout asks Claude Code for your usage when Claude starts or finishes working, and when you come back to the window; there is no timer. No message is sent to a model, so it uses no tokens. Limits of the stop: a long task that crosses the limit while running is not caught until it ends; it covers only sessions running in Fanout, not shells, VS Code or other terminals; it relies on an experimental part of Claude Code. The only guaranteed stop is turning off usage credits in your Claude account.

### Spaces (work and personal side by side)
Create the first space with the **Spaces** button at the bottom of the activity rail. A strip of logos then appears at the far left, with **All** at the top and **+** for another space. Right-click a logo to edit or delete it.

- A space has a name, a logo (a letter on a colour, or a picture), one Claude account and its own projects. Add projects in the space's dialog, or with a project's ⋯ menu.
- The space decides the account. A project's own account setting applies only while it is outside every space. Terminals already running keep the account they started with.
- Each space has its own screen: its tabs and splits. Switching hides the others; their sessions keep running.
- **All** lists every project and keeps the current screen until you open something from another space.
- A logo shows how many of its sessions wait for you, and notifications name the space. ⌘J and ⌘⇧P reach every space.
- Deleting a space keeps its projects; their tabs move to the screen for projects outside any space.

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| ⌘P | Go to file in the focused worktree (`name:line`), opens in its Files tab |
| ⌘⇧P | Quick switcher: fuzzy search across all projects (needs-input worktrees listed first) |
| ⌘1 … ⌘9 | Jump to the Nth visible worktree (collapsed projects/groups are skipped) |
| ⌘⇧[ / ⌘⇧] | Previous / next visible worktree (wraps) |
| ⌘T | New shell tab in the current worktree |
| ⇧⌘T | New Claude session in the current worktree |
| ⇧⌘G | Edit the files of the current worktree's group |
| ⌥⇧←/→ | In Claude's prompt: select by word (then Backspace, ⌘X, ⌘C or type to replace) |
| ⌘⇧←/→ | In Claude's prompt: select to the line start / end |
| ⌘A | In Claude's prompt: select the whole prompt line |
| ⌘W | Close the current tab (asks first if Claude looks busy; never closes the window) |
| ⌘N | New worktree (in the current project) |
| ⌘⇧O | Open current worktree in VS Code |
| ⌘B | Toggle sidebar (remembered) |
| ⌘K | Clear the terminal |
| ⌘\ / ⇧⌘\ | Split right (or close the focused pane when already split) / split down |
| ⌘J | Jump to the next session that needs input |
| ⇧⌘D | View the current worktree's changes (diff tab) |
| ⇧⌘R | Review the current worktree's changes (full window) |
| ⌘, | Settings |
| ⌘⇧C | Copy the selection "clean": unwraps hard-wrapped lines, removes the indent and box borders, keeps code blocks (Settings: "Copy clean by default" makes ⌘C do this too) |
| Two-finger swipe left/right | Move focus to the pane on that side (horizontal swipes over a terminal only; vertical scrolling is untouched) |
| ⇧Enter, ⌘⌫, ⌘←/→ | Newline in Claude, delete line, line start / end (defaults of **Settings → Keyboard → Terminal keys**) |

Every app shortcut above can be changed in **Settings → Keyboard** (click a field, press the new keys; they must include ⌘, built-in keys like ⌘C/⌘K are reserved, duplicates are refused). Terminal keys map any combo to text typed into the terminal (`Shift+Enter = \x1b\r`). The app menu keeps showing the default shortcuts. Terminal font, line height, letter spacing and theme are in **Settings → Terminal**; all of these apply live.

**Making the terminal easier to read** (Settings → Terminal, all live): line height (115–130% reads easier), a **Reading theme** (bright text, a raised "dim grey"), **Reading width** (caps the text at N columns, 60–200, and centres it; the terminal and Claude re-wrap to that width, so copied text is cleaner too; 0 = full width) and **Minimum contrast** (1 = off; 4.5 lifts dim text to a readable level without recolouring everything). **Use readable preset** fills in font 14, line height 125%, the Reading theme, width 110 and contrast 4.5 (press Save to apply). Nothing changes until you choose it.

**Colour markdown and diffs** (Settings → Terminal, live, Claude terminals only, off by default; the readable preset turns it on): raw markdown that Claude prints inside a code block (a PR description, for example) gets coloured headings, dimmed `**`/backtick markers, cyan code, and bullets; ```` ```diff ```` blocks get red/green lines; every code block gets a **copy** button that copies exactly that block. It only adds colour: no text is changed, and nothing is sent to Claude. Plan and question text is styled the same way: numbered steps get an accent number, `Q3 - Title:` labels are amber, `➡️` / `Recommended:` answer lines are green, and `---` dividers are dimmed. Bold is shown as a warm tint (a terminal decoration can only change colour). Claude's own interactive menus (permission and question pickers) are drawn by Claude and are not restyled.

### Status, notifications and git indicators

Each Claude terminal is **Working**, **Needs input**, **Idle** or **Exited**; a worktree shows the most urgent of its Claude terminals (needs input > working > idle > exited). Shell tabs get a dot on the tab but never affect the worktree status, notifications or badge (a dev server printing logs is not "work"). Heuristics (`src/main/status/status.ts`, pure and unit-tested; there is no hook integration, by choice):

- **Working:** the terminal produced output within the last `statusQuietMs` (3000). Claude's spinner redraws constantly while it works. Output within `statusEchoMs` (400) after your keystroke or a window resize is treated as echo/redraw, not work.
- **Needs input:** quiet, and either a terminal bell arrived since your last keystroke, or the last ~800 characters of output look like a permission/yes-no/trust prompt (`Do you want to proceed?`, `❯ 1. Yes`, `(y/n)`, `Esc to cancel`, …). Your next keystroke clears it.
- **Idle:** quiet and neither of the above. **Exited:** the process ended.
- Only the last ~800 characters are kept, in memory, to match prompts; terminal contents are never logged or persisted, and notifications contain only `project / worktree`.
- It is a heuristic: a Claude question asked in plain prose (no prompt pattern, no bell) shows as Idle.

**Notifications** (macOS, when `notifyEnabled`): "Needs your input" whenever a Claude terminal enters Needs input, and "Claude finished" when it goes Working → Idle after at least `statusMinWorkMs` (5000) of work that followed something you typed (so startup redraws don't count). Nothing fires for the worktree you are looking at in a focused window. Clicking a notification focuses that worktree. The **dock badge** counts worktrees needing input. Muting a project silences its notifications and its share of the badge (its dots still show).

**Git indicators:** `±N` changed/untracked files and `↑ahead ↓behind` vs the upstream, per worktree. Refreshed every `gitPollMs` (12000, minimum 5000) for expanded projects only while the window is visible, on window focus, and ~1.5s after a terminal stops working. Uses `git --no-optional-locks status` so it never contends with your own git commands.

## Defaults and decisions (things the spec left open)

- **Auto-start:** the terminal is your login shell (`$SHELL -l -i`); the app waits for the shell's startup output to go quiet (max 4s), then types `exec claude …` into it. `claude` resolves exactly as in your normal terminal. Since M3 it is `exec`, so when Claude exits the pty ends and the tab shows **Session ended** (Restart / Resume last) instead of dropping you into a shell; use `＋ shell` for a shell.
- **Terminal lifetime:** terminals live as long as the app. Quitting kills all child processes (verified: none left behind). Reloading the window in dev mode loses the terminal views (the processes are killed on next quit).
- **Worktree remove:** first tries plain `git worktree remove`; if git refuses (dirty/locked), the real git message is shown and you can choose *Force remove*. "Delete branch too" is off by default and uses `git branch -d` (merged only). The main checkout cannot be removed. Open terminals for that worktree are killed.
- **Base branch default:** `origin/HEAD` if set, else `main`/`master`, else the current branch.
- **Open in VS Code:** resolves `code` via your login shell (GUI apps have a minimal PATH), falling back to `open -a "Visual Studio Code"`.
- **Cursor blink is off by default** (`cursorBlink`): a blinking cursor repaints the terminal twice a second and measured ~7% CPU per visible idle terminal; with it off the whole app idles at about 1% CPU.
- **Shift+Enter** sends ESC+CR (newline in Claude's input); **Cmd+K** clears.
- **Config:** `~/Library/Application Support/Fanout/config.json` (`schemaVersion: 1`, atomic writes). A corrupt file is renamed to `config.json.corrupt-<time>` and a fresh one is used, with a toast. Settings are edited in the Settings dialog (or by hand in that file; invalid or out-of-range values fall back per field on load).
- `FANOUT_DATA_DIR=/some/dir` overrides the config directory (used for testing so real config is never touched).
- The app only **reads** `~/.claude/projects` (session titles, M3) and never writes, moves or deletes anything under `~/.claude`.
- **Grouping** is flat-by-default: a project with no group sits at top level; the group is a free-text tag stored on the project (`group`), edited with ▤.
- **Notifications:** the packaged app is signed ad hoc with its real bundle id (`build.mac.identity: "-"`); a bundle without a valid signature has its notifications silently dropped by macOS. Settings > Status and notifications > **Send test notification** reports whether macOS showed or refused one (with macOS's reason). Sounds are macOS system alert sounds played by the app with `afplay` (`notifySounds`, default: Glass when Claude needs you, off when it finishes), so they play even when banners are blocked; never for the worktree you are looking at or a muted project.

## Not yet built

Search across sessions. Group-level post-create or per-worktree PORT injection are out of scope.

## Troubleshooting

- *Banner says claude / git / editor not found:* the app looks them up with `$SHELL -l -i -c 'command -v …'`, i.e. exactly what a new terminal tab sees. Fix your PATH in your zsh startup files or the Editor command in Settings, then **Settings > Check tools**.
- *Quit seems stuck (rare):* during testing a quit hung a few times because a terminal's child process survived SIGHUP, which blocks node-pty's teardown. The app now escalates to SIGKILL and bounds its quit wait (`ARCHITECTURE.md`, Quit and kill). The exact "spawn-helper stuck in open()" variant could not be reproduced on demand. If it ever happens, force-quit and run `pkill -f spawn-helper` if a stray helper remains.
- *Blank/failed terminal after `npm install`:* run `npx electron-builder install-app-deps`.
- *Open in VS Code does nothing:* make sure `code` works in a login shell (`zsh -lic 'command -v code'`), or set `editorCmd` in the config.
- *zsh prints errors like `_tags:comptags ... can only be called from completion function` at terminal start:* that comes from your zsh startup files whenever zsh runs in any pty; it is not caused by this app.
