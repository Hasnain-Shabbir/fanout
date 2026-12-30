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

All feedback stays in this file until it is built.

## Chat and app feedback after more use (2026-12-29)

9. The chat hangs: Claude has finished but it still says it is working.
10. It shows wrong information.
11. It doesn't show what is going on.
12. It asks for permission a lot, even after I allowed it.
13. The Stop button doesn't stop the running work.
14. It should have a mic button (same as item 5, C3).
15. It should have an option to upload an image.
16. An uploaded image should open in full view when clicked.
17. Chat history should be kept.
18. One shared place to clean up all worktrees, with a button to delete them even with untracked changes.
19. Opening a chat should have some fanout animation.
20. Cool brand animations to use across the app.

From reading the code (not reproduced yet):
- 9, 13: `ChatManager` counts one expected reply per message sent. If Claude answers a message queued during a turn together with another, only one reply comes back and the chat stays "working", also after Stop.
- 11: the chat shows only "Claude is working…". Subagent activity is dropped in `chat/normalize.ts`; there is no current step, elapsed time or queued-message mark.
- 12: "Allow for this session" keeps only the narrow rule Claude suggests, in that one chat.
- 15: built in C2 (picture button under the message box); confirm it shows in the installed app.
- 10: needs an example or a screenshot.

## Editor features from VS Code (2026-12-30)

21. Adding files, editing and the other editor features. List and order (E1 to E7): [VSCODE_FEATURES.md](VSCODE_FEATURES.md).

## Look and effects (2026-12-30)

22. Gradients and effects for the chat, the app and the landing page: [DESIGN_INSPIRATION.md](DESIGN_INSPIRATION.md).

## Spaces for separate accounts (2026-12-30)

23. The biggest problem: keep personal and company accounts organised and switchable, both running at once. [SPACES.md](SPACES.md). Ahead of the order below.

## Battery use (2026-12-30)

24. The app uses a lot of battery; find and fix the performance bottlenecks. [PERFORMANCE.md](PERFORMANCE.md)

## Already there
⌘⇧P quick switcher, ⌘J next session that needs input, ⌘1–9, status dots, saved workspaces (by hand), History per worktree, the Changes view with a whole-branch mode.

## Plan, in build order

Order: R1, S1, E1, R2, R3, H1, E2, E3, W1, C3, F1, N1, A1, F2, S2, N2, N3, then F3 and F4. F1 to F4 are the stages in [FLOW_REVIEW.md](FLOW_REVIEW.md).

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

### R1. The chat tells the truth (items 9, 10, 11, 13): 9, 11, 13 built 2026-12-29, awaiting a real-use try
Cause, reproduced with the real CLI (2.1.325) and a fake model server: queued messages are answered in one result, so the app's count never reached zero; Stop ended only the current turn, so queued messages ran next. Item 10 still needs an example.
- Working and idle follow what Claude reports, not a count of messages; Stop always ends the turn and drops queued messages.
- Show the current step, subagent activity, elapsed time and queued messages.
- Done when: a message sent mid-turn and a Stop mid-turn both leave the chat idle, covered by tests.

### R2. Fewer permission prompts (item 12)
- Find which prompts repeat, then make "Allow for this session" cover them and say what it will allow.
- Stays in memory only, never written to a settings file.

### R3. Images open in full view (item 16)
- Click a thumbnail, sent or not yet sent, to see it full size; Esc closes.

### H1. Chat history (item 17)
- A list of this worktree's past chats; reopen one with its messages and continue it.
- Reads the sessions Claude already stores; the app keeps no copy of conversation text.

### W1. Worktree cleanup (item 18)
- One screen with every worktree of every project: changed and untracked counts, unpushed commits, running sessions, last used.
- Select several and delete, including ones with untracked changes. That loss is permanent, so the confirmation names the files. The main checkout is never offered.

### A1. Brand animations (items 19, 20)
- A fanout motion (one line branching into many) for a new chat, the working state, a new worktree and empty screens.
- To choose from a few samples first. Plays once or only while working, respects reduced motion, idle CPU stays near zero.

### C3. Voice input (items 5, 14)
- The VS Code extension's dictation needs a claude.ai login and is part of Anthropic's own clients. No way for an SDK app to use it was found in the SDK types.
- The browser speech API is reported not to work in Electron.
- Today: macOS Dictation in the message box (not yet tried in Fanout).
- Build: a mic button backed by a small native helper using Apple's on-device speech recognition. To check first: languages available on device, permissions, packaging and signing.
- Rules touched: microphone permission for the app; audio never stored or sent anywhere by the app.
- Done when: click the mic, speak, and the text appears in the box without being sent.

### S1. New worktrees get the project's skills (item 4): built 2026-12-30, in its own pull request
Copying is now on by default and covers `.env*`, `.claude`, `.agents` and `CLAUDE.local.md`; a worktree menu action fills existing ones.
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
