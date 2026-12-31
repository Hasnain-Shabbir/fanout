# Changelog

All notable changes to Fanout. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).


## [Unreleased]

### Changed
- Less memory and battery: reopened Claude tabs and chats start only when you first open them, working spinners redraw in 8 steps, and git and dev servers are checked once a minute while another app has focus.

### Removed
- Colouring of markdown and diffs inside terminals, and its copy buttons on code blocks. It cost CPU for every session that was printing. Chats, the Reply pane and file preview still format markdown.

### Added
- Review by flow: one click groups a branch's changed files by what they do, in the order the code runs, with each step explained and the token cost shown.
- Voice input in chats (macOS 26+): click the microphone, speak English, and the words appear in the message box. Recognised on your Mac; nothing is sent until you send it.
- Chat: copy a whole reply as markdown or a single code block; code is coloured; replies are larger and easier to read; the view glides to new messages.
- Plan limits: the status bar shows session, weekly and extra usage. At 98% of a limit, working terminals and chats are interrupted and you are alerted, so work does not spill into paid usage (Settings can turn the stop off). Checking uses no tokens.
- Review changes (⇧⌘R): a full-window view of a worktree's changes with nothing else on screen. Risky files come first, then the rest from the data outwards, and files you mark as reviewed stay marked until they change.
- Reopen on launch: your tabs and splits come back, and Claude sessions and chats resume their conversation. Turn it off in Settings.
- Editor: Preview a markdown file as formatted text (button, or ⇧⌘V).
- Search across the files of a worktree (⇧⌘F): match case, whole word, regular expressions, include and exclude, and replace all with a preview.
- Explorer file operations: new file and folder, rename, move by dragging, duplicate, move to Trash, copy path, reveal in Finder, and a right-click menu. Open editor tabs and unsaved edits follow a rename or move, and are kept when a file is trashed.
- Chat tabs: talk to Claude in a readable chat view (streaming replies, folded tool calls, Allow/Deny, slash commands, images) instead of a terminal, using the same `claude` and project account.
- Chat: "Always allow" says what it covers and is remembered per project, across chats and restarts, with a list to remove entries in the project settings. Commands with `$(…)`, variables or loops can be remembered too.
- A second (or third) Claude account: add it under Settings > Claude and pick it per project. Terminals, session history and the context view use that account's own config folder.
- An activity rail with Explorer and Changes views for the current worktree.
- Click an image in a chat, sent or not, to see it over the whole window; click it again for full size.
- Reopen a past session as a chat, with its messages: from History in the sidebar or the clock button in a chat.
- Editor: brackets and quotes close themselves, ⌥-click adds cursors, ⌃G goes to a line, word wrap (⌥Z), auto save (off by default), and colours for Ruby, shell, YAML, TOML, Go, Rust, Swift, SQL, XML and Dockerfiles.
- Clean up worktrees: one screen for every project's worktrees, showing what is in each, to remove several at once after a confirmation that names the files.
- Spaces: keep work and personal apart. A space has a logo, its own projects, one Claude account and its own screen; sessions in hidden spaces keep running and show on the logo when they need you.

### Changed
- The file tree moved from the Files tab into the sidebar; the Files tab is now the editor.

### Fixed
- The editor refuses files inside `.git` in any letter case.
- Chat no longer stays on "working" when Claude answers several messages in one reply.
- Stop in chat now also drops queued messages and running subagents, and is not shown as an error.
- Chat shows the current step, elapsed time, running subagents and which messages are queued.
- New worktrees now get your local files by default, including `.claude` and `.agents` skills and `.env*`. **Copy local files from main** in a worktree's menu does it for existing ones.

## [0.2.0]

First public release (0.1.0 was only used internally and was never published).

### Added
- Go to file on Cmd+P (`name:line` jumps to the line); the worktree switcher moved to Cmd+Shift+P.
- File links in a terminal open in the worktree's Files tab beside the terminal (Shift-click opens your editor); setting "Open file links from the terminal in".
- Claude model choice per project and per new session (Opus, Sonnet, Haiku).
- Settings: notification sounds (a sound when Claude needs you) and a "Send test notification" button.
- Running strip shows memory per dev server, CPU on hover and a total.
- A worktree whose folder was deleted shows as "missing" with a Clean up action.

### Fixed
- The spinner no longer keeps running while Claude is idle; a busy shell tab shows a steady dot.
- Notifications: the app is now signed ad hoc so macOS accepts it as a notification sender.
- A taken worktree name gets a free suggestion; typed names are turned into valid folder names.
- Closing a tab or session asks first while Claude is busy or servers run; removing a worktree stops its servers.

## [0.1.0]

Internal, never published.

- One real `claude` CLI per git worktree, in embedded terminals, with a project and worktree sidebar.
- Per-session status (working, needs input, idle), macOS notifications and a dock badge.
- Split panes, quick switcher, diff pane, files pane, reply pane, dev-server detection per worktree.
- Feature groups: one feature across several repos with shared notes and handoff prompts.
- Opt-in status hooks, VS Code workspace files, session history from `~/.claude/projects` (read-only).
- Opt-in update check (off by default).

### Upgrading from the pre-release build

- The app data folder moved from `wt-claude` to `Fanout`. Your settings are copied once on first start; the old folder is left untouched.
- If you installed status hooks before, apply them once again from the project's hook button: the hook script was renamed.
