# Next batch: find your place, understand the work

Said on 2026-12-29, after the first try of the chat view ("more good, I just loved it"):

1. Switching between worktrees is the hardest part: remembering where I was and which sessions are running, and it gets harder with more worktrees.
2. Checking the code, or a feature we worked on, is hard to understand.

More, the same day:

3. I use shared skills in my repos. The app should have a "home skills" place, drawn like a graph, where I give a project access, and all its worktrees then inherit the same skills.
4. A new worktree doesn't get the Claude skills.

All feedback stays in this file until it is built. More chat UI feedback will follow after more use.

## Already there
⌘⇧P quick switcher, ⌘J next session that needs input, ⌘1–9, status dots, saved workspaces (by hand), History per worktree, the Changes view with a whole-branch mode.

## Plan, in build order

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
A summary page per worktree: what I asked, the commits on the branch, the files changed against the base branch, each opening its diff. File edits in chat shown as real diffs.
- Built from git and the session files, so it costs no usage. An "Explain these changes" button that asks Claude (uses the account's limits) can follow if the page is not enough.
- Done when: a day later I can see what a feature changed and why without scrolling a terminal.

## To decide before building
- S2: connect single skills, or groups of skills (recommended: single, with "select all")?
- S2: is the home a plain folder or a git repo the app can pull (recommended: a folder first, no network)?
- N1: restore automatically on launch (recommended), or ask each time?
- N2: fill the note from the first prompt (recommended), or only when typed?
