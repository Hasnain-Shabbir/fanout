# Next batch: find your place, understand the work

Said on 2026-12-29, after the first try of the chat view ("more good, I just loved it"):

1. Switching between worktrees is the hardest part: remembering where I was and which sessions are running, and it gets harder with more worktrees.
2. Checking the code, or a feature we worked on, is hard to understand.

More, the same day:

3. I use shared skills in my repos. The app should have a "home skills" place, drawn like a graph, where I give a project access, and all its worktrees then inherit the same skills.
4. A new worktree doesn't get the Claude skills.

Chat issues, the same day:

5. No mic in the chat.
6. Images can't be added.
7. Slash commands don't work.

A new feature, the same day:

8. I don't know which file to review first. I want to review a change flow by flow, later with the UI beside the code. Full note: [FLOW_REVIEW.md](FLOW_REVIEW.md).

All feedback stays in this file until it is built. More chat UI feedback will follow after more use.

## Already there
⌘⇧P quick switcher, ⌘J next session that needs input, ⌘1–9, status dots, saved workspaces (by hand), History per worktree, the Changes view with a whole-branch mode.

## Plan, in build order

Order: C1, C2, S1, F1, C3, N1, F2, S2, N2, N3, then F3 and F4. F1 to F4 are the stages in [FLOW_REVIEW.md](FLOW_REVIEW.md).

### C1. Slash commands in chat (item 7): built 2026-12-29, awaiting a real-use try
Checked 2026-12-29 with the real CLI (2.1.325) through the SDK, without a login: it lists 48 commands for an empty account, and `/context` and `/usage` return output. `/help` answers "isn't available in this environment". Not yet reproduced in the app's own chat view.
Gaps: no `/` menu in the composer; some command messages are dropped by `chat/normalize.ts`; terminal-only commands have no chat equivalent.
- A `/` menu from the SDK's command list (with project and user commands and skills), filtered as you type.
- Show command output, including `/compact`.
- The app handles `/clear` (new chat) and `/model` (picker) itself; for terminal-only ones such as `/login`, offer "open in a terminal".
- Done when: typing `/` lists commands and each listed one visibly does something.

### C2. Images in chat (item 6): built 2026-12-29, awaiting a real-use try
- Paste, drop or pick PNG, JPEG, GIF or WebP; thumbnails with remove; sent as image blocks through the SDK.
- Type, size and count checked in main; never logged or stored.
- Done when: a pasted screenshot gets an answer about its contents.

### C3. Voice input (item 5)
- The VS Code extension's dictation needs a claude.ai login and is part of Anthropic's own clients. No way for an SDK app to use it was found in the SDK types.
- The browser speech API is reported not to work in Electron.
- Today: macOS Dictation in the message box (not yet tried in Fanout).
- Build: a mic button backed by a small native helper using Apple's on-device speech recognition. To check first: languages available on device, permissions, packaging and signing.
- Rules touched: microphone permission for the app; audio never stored or sent anywhere by the app.
- Done when: click the mic, speak, and the text appears in the box without being sent.

### S1. New worktrees get the project's skills (item 4)
Cause (checked 2026-12-29 on both configured projects): `.claude/skills` and `.agents/skills` are git-ignored, so a worktree does not get them, and "Copy into new worktrees" defaults to `.env*` only.
Also seen: user-level skills live in the default account folder; the second account has none, so its sessions do not see them.
- Workaround now: add `.claude/skills` (and `.agents/skills`) to the project's copy list.
- Fix: copy or link skills into new worktrees by default, and offer to add them to worktrees that already exist. The current copy skips symlinks and goes stale when the source changes.

### S2. Home skills (item 3)
One shared skills folder (or repo) chosen in Fanout. A graph view: skills on one side, projects on the other; connecting them gives that project, and every worktree of it, those skills.
- Sketch: links, not copies, at `<worktree>/.claude/skills/<name>`, kept out of git through the repo's local exclude file, so an edit in the home folder reaches all worktrees and both accounts.
- To check first: that `claude` loads linked skill folders; what happens when the project already has a skill of the same name (the project's should win).
- Rules touched: the app would create and remove links inside worktrees, only its own, never under `~/.claude`.
- Done when: I connect a skill once and a new session in any worktree of that project lists it.

### N1. Reopen where I left off
On launch, bring back the last screen: tabs, splits, focused worktree. Claude terminals resume their conversation; chats reopen as chats with their earlier messages (needs reading a past session into the chat view).
- Builds on the saved-workspace code. Changes the "layout is never persisted" rule in CLAUDE.md.
- Done when: quit and reopen with two projects, a split, a terminal and a chat, and all return.

### N2. A note on every worktree
One line saying what the worktree is for, shown in the sidebar, the quick switcher and the pane header. Filled from the first prompt of its newest session, editable.
- Done when: I can tell worktrees apart without opening them.

### N3. One overview of running work
A rail view listing every open session in all projects, grouped Needs you / Working / Idle, each with worktree, note, account, last activity and changed-file count. The quick switcher orders by most recently used, so one keystroke goes back.
- Done when: "what is running and where was I?" is answered on one screen.

### N4. Understand what was done
Replaced by flow review, stages F1 and F2 in [FLOW_REVIEW.md](FLOW_REVIEW.md).

## To decide before building
- C3: a built-in mic button (recommended: Apple on-device), or is macOS Dictation enough?
- S2: connect single skills, or groups of skills (recommended: single, with "select all")?
- S2: is the home a plain folder or a git repo the app can pull (recommended: a folder first, no network)?
- N1: restore automatically on launch (recommended), or ask each time?
- N2: fill the note from the first prompt (recommended), or only when typed?
