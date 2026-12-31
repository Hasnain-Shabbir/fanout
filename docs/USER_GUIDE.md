# Fanout user guide

Fanout (repo `fanout`) is a Mac app for running many Claude Code sessions at the same time. Each session lives in its own **git worktree**, so several features, or the frontend and backend of one feature, can be worked on in parallel without the sessions stepping on each other.

It runs the real `claude` command-line tool, in real terminals or, if you prefer, in a chat tab. The app does not talk to any service itself and has no telemetry; `claude` uses your own login. Your files stay in your editor (VS Code by default); this app is where the Claude sessions live.

**Contents**

1. [Before you start](#1-before-you-start)
2. [A tour of the window](#2-a-tour-of-the-window)
3. [Projects and worktrees](#3-projects-and-worktrees)
4. [Working with Claude sessions](#4-working-with-claude-sessions)
5. [Knowing which session needs you](#5-knowing-which-session-needs-you)
6. [Split view (panes)](#6-split-view-panes)
7. [Reviewing work: Changes, Files, Reply and Context](#7-reviewing-work-changes-files-reply-and-context)
8. [Groups: one feature across several repos](#8-groups-one-feature-across-several-repos)
9. [Dev servers](#9-dev-servers)
10. [VS Code integration and workspaces](#10-vs-code-integration-and-workspaces)
11. [Making the terminal comfortable to read](#11-making-the-terminal-comfortable-to-read)
12. [Settings reference](#12-settings-reference)
13. [Keyboard shortcuts](#13-keyboard-shortcuts)
14. [What the app does and does not touch](#14-what-the-app-does-and-does-not-touch)
15. [Troubleshooting](#15-troubleshooting)
16. [Glossary](#16-glossary)

---

## 1. Before you start

### Requirements

- A Mac with Apple Silicon.
- `git`.
- `claude` (Claude Code), installed and logged in. Run `claude` once in a normal terminal to check.
- Optional: VS Code with the `code` command (or Cursor / `code-insiders`; set the command in Settings).

### Install

```bash
npm install
npm run install-local        # builds the app and copies it to /Applications/Fanout.app
open "/Applications/Fanout.app"
```

If macOS says the app is damaged or cannot be opened (it is unsigned), run:

```bash
xattr -dr com.apple.quarantine "/Applications/Fanout.app"
```

### First launch

On start the app looks for `git`, `claude` and your editor command the same way a new terminal tab would. A banner appears for anything missing, saying what to install or which setting to change. After fixing your PATH or the editor command, use **Settings → Tools → Check tools**.

---

## 2. A tour of the window

![Sidebar and context chip](screenshots/01-sidebar-and-context-chip.png)

| Area | What it is |
|---|---|
| **Sidebar (left)** | Everything you can open: *Feature groups* at the top, then your projects, each with its worktrees, each with its sessions. Drag the edge to resize (double-click resets). Hide it with ⌘B. |
| **Panes (centre)** | Where terminals and viewers live. Each pane has a tab strip. You can split the area into several panes. |
| **Status bar (bottom)** | For the worktree in front: branch, changed files, ahead/behind, running dev servers, the context chip and an *Open in VS Code* button. |
| **Sidebar footer** | Buttons: add project, workspaces, running servers, groups, VS Code workspace, settings. |

### The status dots

Every worktree row has a dot that shows its most urgent Claude session:

| Dot | Meaning |
|---|---|
| Working | Claude is producing output right now. |
| Needs input | Claude is waiting for you (a permission prompt, a question, a bell). |
| Idle | Claude is at its prompt and quiet. |
| Exited | The session ended. |

Shell tabs (the `$` tabs) never change a worktree's status, so a dev server printing logs does not look like "work". A busy shell tab shows a steady dot instead of the spinner; the spinner always means Claude.

Next to a worktree you also see `±N` (N changed or untracked files), `↑N` / `↓N` (commits ahead of / behind its upstream) and the ports of any dev servers running inside it.

---

## 3. Projects and worktrees

### Add a project

1. Click **Add project** in the sidebar footer.
2. Pick a git repository. Any folder inside the repo works; the repo root is stored.

The project appears as a collapsible node listing its worktrees. The main checkout is shown as a worktree labelled with its branch.

Rename a project from its menu. Renames are **display-only**: nothing on disk or in git changes.

Removing a project from the app never deletes anything on disk.

### Create a worktree

Click **＋** next to a project (or press ⌘N).

- **New branch** (default): give it a name and a base branch. The base defaults to `origin/HEAD`, else `main` / `master`, else the current branch.
- **Existing branch**: pick a branch that is not already checked out in another worktree.

The name can be anything: the dialog shows the folder name it will use (`provider and specialties` → `provider-and-specialties`). If that folder is already taken, the dialog says why as you type and offers a free name (`dev-2`): for example the old `dev` worktree is still there, now on another branch.

The default location is a sibling folder: `../<repo>-worktrees/<name>`. You can change the base folder in Settings; it must be an absolute path and must not be inside the repo.

The dialog also shows two optional helpers, exactly as they will run:

- **Copy local files**: git only checks out tracked files, so untracked local files such as `.env*`, `.agents/` or `.claude/settings.local.json` are missing from a new worktree. They are copied from the main checkout unless you untick this. For a worktree that already exists, use **Copy local files from main** in its menu. Files are never overwritten, symlinks are skipped, `.git`, `node_modules` and `.claude/worktrees` are never copied, and there is a limit of 2000 files / 50 MB. The list is per project (default `.env*`, `.claude`, `.agents`, `CLAUDE.local.md`); edit it in the project's settings, where the app also suggests untracked entries it finds.
- **Post-create command**: a command you saved on the project (for example `npm install`). It runs in a new **setup** shell tab once, only for a worktree created through this dialog. The dialog shows the exact command first and lets you skip it. It is one line; chain steps with `&&`.

### Worktrees created elsewhere

Worktrees you make from a terminal or from VS Code show up when the window regains focus, or when you press ↻.

If a worktree's folder was deleted outside the app, git still lists it and refuses to reuse its name. The sidebar shows it as **missing**: click it (or **Clean up** in the create dialog) to run `git worktree prune` after you confirm. That only drops git's records of worktrees whose folders are gone; no files or branches are deleted.

### Remove a worktree

Open the worktree's **⋯** menu → **Remove**.

- The app first tries a plain `git worktree remove`. If git refuses (uncommitted changes, locked), you see git's real message and can choose **Force remove**.
- **Delete branch too** is off by default and only deletes a branch that is fully merged.
- The main checkout cannot be removed.
- Terminals of that worktree are closed first. If Claude looks busy, you are asked to confirm.
- Dev servers running in that worktree are listed in the dialog and stopped before it is removed, so nothing keeps running from a deleted folder.

Closing a single tab asks first when Claude looks busy in it, or when a dev server is running in that worktree (a server started from that tab stops with it). The question names the server's port.

### Clean up several at once

The trash-can button at the bottom of the sidebar's icon column lists the worktrees of **every** project: changed, untracked and ignored files, commits not pushed (or not in main, without a remote), open sessions, running servers and when each was last used. Main checkouts are not listed, and locked worktrees cannot be picked.

Pick some and press **Remove…**. The next screen names the files that will be lost, **including ignored ones such as `.env`**. The folders are deleted for good, not moved to the Trash. Commits stay on their branches unless you also delete the branch (only fully merged ones). A worktree whose files or commits changed since the list was read is kept.

### Other worktree actions

Open terminal, Open in VS Code, Reveal in Finder, Copy path, Copy branch, View changes, rename (display only), and the dev-server actions (Open / Stop) when a server is running there.

### Project groups (sidebar tag)

The **▤** button on a project row lets you give projects a free-text group name, e.g. "SaaS setup". Projects sharing a name nest under one collapsible header. This is only a sidebar tag; it is not the same as *Feature groups* (section 8).

**🔔** on a project row mutes its notifications and its share of the dock badge (its dots still show).

---

## 4. Working with Claude sessions

### Open a session

Click a worktree. A terminal opens in that folder and runs `claude`. Click another worktree and the first one **keeps running in the background**; click back and you are exactly where you left off, scrollback included.

Terminals live as long as the app does. Quitting the app ends all of them.


**Choosing the model:** set a default per project in the project's **⋯ → Project settings** (an alias such as `opus`, `sonnet`, `haiku`, or a model id), or pick one for a single session from the worktree's **⋯** menu (**New session with Opus / Sonnet / Haiku**). The tab title shows the one-off choice. To switch the model of a session that is already running, use Claude's own `/model`.
### Tabs

Each pane's tab strip has:

- `✻` Claude tabs and `$` shell tabs. Close with × or ⌘W (you are asked first if Claude looks busy; ⌘W never closes the window).
- **＋ claude**: another Claude session in the focused pane's worktree.
- **＋ shell** (⌘T): a plain shell in that worktree (dev servers, tests, git).
- Double-click a tab title to rename it (display only).

### Past sessions: resume and continue

Under each worktree, **▸ Sessions** lists what Claude has stored for that folder:

- **New session** runs `claude`.
- **Continue last** runs `claude --continue`.
- Each past session shows its first prompt (cut at 80 characters), message count and time. Click one to open a tab running `claude --resume <id>`. If it already has a tab, you are switched to it.
- A session that cannot be read shows `(unreadable session)`; one with no typed prompt shows `(no prompt)`.

The list refreshes when the window gets focus, after a terminal finishes working, and with ↻. The app only **reads** Claude's session files; it never writes, moves or deletes them, and session text is never logged or stored.

Your **Claude arguments** setting (for example `--model opus`) is added first to every command the app builds.

### When Claude exits

The tab does not close. A bar appears with the exit code and three buttons: **Restart** (same command; a resumed tab resumes the same session), **Resume last** and **Close tab**. The output stays visible above the bar.

### Clickable file links

Text like `src/app.ts`, `src/app.ts:42` or `src/app.ts:42:7` in terminal output is clickable when that file exists inside the terminal's own worktree. Click to open it in Fanout's Files tab, beside the terminal, at that line (the terminal stays visible: an existing Files tab is used, else another pane, else the pane is split). ⇧-click opens it in your editor instead. **Settings → Editor and worktrees → Open file links** swaps the two. Paths that point outside the worktree (through `..` or symlinks) are never linked, and paths broken across two terminal rows are not linked.

### Dropping files and pasting

Drag a file onto a terminal to paste its path. Paste works as in any terminal, including multi-line paste into Claude.

---

## 5. Knowing which session needs you

### How status is decided

By default the app reads *when* output arrives, never *what* it says (only the last ~800 characters are kept in memory to spot prompts like `Do you want to proceed?` or `(y/n)`, and they are never stored or logged):

- **Working**: visible output within the last few seconds (default 3 s). Output that is only terminal control codes (title or cursor updates) does not count, nor does output right after your own keystroke or within 1.5 s of a resize (redraws). A new tab starts Idle.
- **Needs input**: quiet, and either a terminal bell arrived since you last typed, or the end of the output looks like a permission or yes/no prompt. Your next keystroke clears it.
- **Idle**: quiet and neither of the above.

This is a heuristic. A question asked in plain prose, with no prompt pattern and no bell, shows as Idle. For exact status, turn on **status hooks** (below).

### Status hooks (optional, recommended)

The **⚑** button on a project row installs small Claude Code hooks so the app is *told* when Claude needs input or finishes a turn, instead of guessing.

1. Click ⚑ on the project.
2. The app shows the exact change it would make to each worktree's `.claude/settings.local.json`.
3. Confirm. Nothing is written until you do. **Remove** takes out only the entries the app added.

Good to know: hooks apply to sessions started **after** installing, and only after you have accepted Claude's own "trust this folder" prompt. Tabs that are fed by hooks show a ⚑. The hook records only an event name, terminal id, session id, folder and time. No prompts, no transcript text, no network. Nothing is ever written under `~/.claude`.

### Notifications and the dock badge

With notifications on (Settings), macOS notifies you when a Claude session **needs your input**, and when one **finished** after working at least ~5 seconds on something you typed. Notifications say only `project / worktree`. Nothing fires for the worktree you are looking at in a focused window. Clicking a notification focuses that worktree. The dock badge counts worktrees needing input.

Fanout also plays a sound when Claude needs you (Glass by default; pick another or turn it off in **Settings → Status and notifications**, with a separate sound for "finished", off by default). The sound plays even when macOS blocks banners.

If nothing appears, press **Send test notification** in the same Settings section: it tells you whether macOS showed the notification or refused it (and why). Then check **System Settings → Notifications → Fanout** and that Focus / Do Not Disturb is off.

### Jumping to the session that needs you

- **⌘J** jumps to the next session that needs input.
- **⌘⇧P** opens the quick switcher: fuzzy search across every project and worktree, with "needs input" ones listed first.
- **⌘P** is **Go to file**: fuzzy search over the files of the worktree you are in (the Files tab's list: tracked and untracked, not ignored). `app.ts:42` opens at line 42. The file opens in that worktree's Files tab, in the current pane.
- **⌘1 … ⌘9** jump to the Nth visible worktree; **⌘⇧[ / ⌘⇧]** go to the previous / next one.

---

## 6. Split view (panes)

Every pane has its own tab strip, so you can watch two or more sessions side by side, for example frontend and backend of the same feature.

- **Split**: the ◫ / ▭ buttons on a pane, **⌘\\** (split right; press again to close the focused pane) or **⇧⌘\\** (split down).
- **Resize**: drag a divider; double-click it to equalise.
- **Tile**: the grid button tiles all panes evenly (up to 9).
- **Drag and drop**: drag a tab, a live session or a worktree onto a pane. The middle adds it as a tab; an edge splits there.
- **Move focus**: two-finger swipe left or right over a terminal moves focus to the pane on that side. Vertical scrolling is not affected.
- **Close a pane**: its tabs move to the neighbour. Nothing is restarted or killed.

New sessions always open in the focused pane's worktree. The layout is not saved between launches.

---

## 7. Reviewing work: Changes, Files, Reply and Context

These are read-only tabs that sit next to your terminals. None of them has a terminal behind it and none can change your repo.

### Review by flow

Open a review (⇧⌘R), choose **By flow** and click **Group into flows**. Claude reads the changed file names and shortened diffs and groups the files by what they do, in the order the code runs. Each step says what changed, what comes in and what goes out. **J** and **K** move between steps and **M** marks one reviewed. Changed files that fit no flow are under **Other changes**.

It is one call on your account, only when you click, and the screen shows how many tokens it used. Secret-looking files (such as `.env` or keys) and lock files are sent by name only. Claude can be wrong about what a step does, so check the diff.

### Changes (diff) tab: ⇧⌘D

![Diff, unified](screenshots/06-diff-unified-vscode-colours.png)

Open from the pane's diff button, **⇧⌘D**, or **View changes** in a worktree's ⋯ menu.

- The left list shows every changed file with its status (**A**dded, **M**odified, **D**eleted, **R**enamed, **U**ntracked), line counts and a filter box.
- Click a file (or use ↑ / ↓) to see its patch with line numbers, **unified** or **side-by-side**.
- **Uncommitted** compares the working tree with HEAD (staged, unstaged and untracked). **Branch vs base** compares with the merge-base of the default branch: what a pull request would contain, plus your uncommitted work.
- It refreshes when you open it, when the app regains focus and with the refresh button. There are no timers.
- The copy button copies that file's patch.
- Limits: 500 files listed, 1 MB per patch, 3000 lines shown at once ("Show all" for more).

![Diff, split](screenshots/07-diff-split.png)

### Explorer, Changes and the Files tab

The icon rail on the left switches the sidebar between **Projects**, **Explorer** and **Changes**. Explorer and Changes show the worktree of the terminal you are looking at, so click a worktree under Projects first.

- **Explorer:** the worktree's files (what git tracks plus untracked files, capped for size). Toggle **changed only** to show just modified and new files.
- **Changes:** the changed files, uncommitted or against the base branch. A click shows that file's diff.

Opening a file or diff keeps your running terminal visible: it appears in a pane beside it. The **Files tab** is a small editor for existing text files; **⌘S** saves.

![Explorer beside a running session](screenshots/18-explorer.png)

![Changes beside a running session](screenshots/19-changes.png)

## Chat instead of a terminal

The speech-bubble button in a pane's header (or **New chat** in a worktree's menu) opens a chat with Claude for that worktree. It runs your installed `claude` with the same settings, memory files, connectors and project account as a terminal.

- **Enter** sends, **Shift+Enter** adds a line, **Esc** or the stop button interrupts.
- Type **/** for Claude's commands, including your project's own commands and skills. Arrows move, **Tab** completes, **Enter** picks. `/model ` lists the models, `/clear` empties the conversation.
- Paste, drop or pick images (the picture button). Up to five per message; large ones are scaled down.
- Click an image, sent or not, to see it over the whole window. Click it again for its full size; **Esc** closes it.
- Each tool call is one line; click it to see the command or edit and its output.
- When Claude needs permission you get **Allow**, **Deny** and usually **Always allow …**, which says what it will cover (for example `npm test …`, this exact command, or all file edits). It is remembered for every chat of the project, also after you quit; see and remove the entries under the project's settings, **Always allowed in chat**. Terminal sessions do not use this list. Its questions appear as buttons with an "Other" box.
- The selector picks **Ask before edits**, **Edit automatically** or **Plan mode**.
- The terminal button at the top right continues the same conversation in a terminal.
- The clock button lists this worktree's past sessions, from chats and terminals; pick one to read it and carry on. In the sidebar's **History**, the chat button on a row (or right-click) does the same.

Commands that need a terminal, such as `/resume` or `/login`, answer that they are not available here.

While Claude works, the line under the conversation shows the current step, the time so far and any running subagents. A message you send meanwhile is marked **Queued** until Claude takes it. **Stop** (or Esc) ends the work, including subagents, and drops queued messages.

Not there yet: `@` file mentions, a mic, and reopening an earlier chat (use a terminal's History for that). Chats are not saved in workspaces, extra `claude` arguments from Settings apply to terminals only, and `/login` has to be done in a terminal.

## Two Claude accounts

Keep, say, a company login and a personal one, each with its own connectors and history.

1. **Settings → Claude → Other Claude accounts:** add a line such as `Personal = ~/.claude-personal`. Name your default login (`~/.claude`) in the field above it.
2. On a project: **⋯ → Project settings → Claude account**.
3. The first terminal in a new account folder asks you to `/login`. Fanout never sees or stores your credentials.

Badges on the project, tab and status bar show which account you are in. Changing a project's account affects new terminals only. To rename an account, assign it again in the projects that used it.

![Account badges on the project and tabs](screenshots/16-account-badges.png)

### Search (⇧⌘F)

The magnifier in the sidebar's icon column searches every file of the current worktree that git tracks or would track.

- The buttons in the box are **match case**, **whole word** and **regular expression**. The **⋯** button adds files to include and exclude: `src`, `*.ts`, `src/**/*.{ts,tsx}`, separated by commas.
- Click a result to open the file at that line, beside your terminal. **×** on a file leaves it out.
- The arrow on the left opens **Replace**. Each result shows the old and new text; with a regular expression `$1` and `$&` work. **Replace all** asks first, saves the listed files right away and cannot be undone from Fanout.
- A file that changed since the search, or has unsaved edits in the editor, is not written.
- Binary files, files over 1 MB and symbolic links are not searched. A search stops after about 2000 matches and says so.

### Editing

The Files tab is for quick edits. **⌘S** saves.

| Keys | What it does |
|---|---|
| ⌥-click, ⌥⌘↑ / ↓ | Add a cursor |
| ⇧⌥-drag | Select a column |
| ⌘D, ⇧⌘L | Also select the next match, or all matches |
| ⌘/ | Comment or uncomment |
| ⌃G | Go to a line |
| ⌥Z | Word wrap on or off |
| ⌘F | Find and replace in the file |

Brackets and quotes close themselves. The buttons above the file turn on **word wrap** and **auto save**, which saves a second after you stop typing. Both are also in Settings and are off at first. Auto save never overwrites a file that changed on disk: you get the usual choice to reload or overwrite.

### Reply tab

A readable, formatted view of Claude's **latest reply** (headings, lists, bold, code blocks, coloured diffs). It is not a chat: there is no input, and nothing you do here is sent to Claude. Every code block has its own **copy** button, handy for a PR title or description, plus **Copy as markdown** for the whole reply. Links and images are shown as plain text. It refreshes when you open it or press the button.

With several sessions in one worktree (groups, splits) the reply comes from that worktree's newest session.

### Context chip and breakdown

The **ctx** chip in the status bar shows how full the Claude context window is for the session in front.

![Context chip](screenshots/01-sidebar-and-context-chip.png)

Click it to open the **Context** dialog: a sorted list of what is using the window (system prompt, tools, memory files, skills, messages, free space), with a toggle for a grid view. The numbers come from running `/context` against that session on demand; this is the only time the app runs `claude` non-interactively, and only when you click.

![Context breakdown](screenshots/15-context-breakdown.png)

---

## 8. Groups: one feature across several repos

A real feature often needs a frontend change *and* a backend change. A **group** ties one worktree from each repo together, gives their Claude sessions a **shared notes folder**, and helps them hand work to each other, without either session reading the other's repo.

### What a group is

- A name (e.g. "F01 Auth") and a list of members: a worktree plus a **role** (Frontend, Backend, ...).
- A **group folder** in the app's data folder (outside every repo, never committed). It is the shared memory:

| File | Purpose |
|---|---|
| `GROUP.md` | Who is who, where the files are, the "one writer per file" rules |
| `BRIEF.md` | What the feature is, in your words |
| `IMPLEMENTED.md` | The frontend design *as built* |
| `CONTRACT.md` | The backend API contract |
| `decisions/` | Architecture decision records (ADRs); the only part worth keeping |
| `LOG.md` | Running log |
| `scope/` | Verbatim copies of the parts of your original scope that matter (after import) |

### Create a group

1. Click the layers button (**Groups**) in the sidebar footer, then create a group.
2. Name it (a name like `quiet-harbor` is suggested; press the shuffle button for another or type your own) and add members: pick a worktree and a role for each. A member row can also be a **brand-new worktree** (with its own branch), which is created in that repo when you save the group.
3. The group folder is created with starter files.

![Group new worktree](screenshots/13-group-new-worktree.png)

### Import the scope (optional)

If your product scope lives in markdown files, the group can keep its own **word-for-word copy** of only the sections a feature needs:

1. In the group dialog choose the **scope folder** (the folder where your scope documents live).
2. Add the **feature file** and its **task files** by hand.
3. The app follows the pointers in them: markdown links with an anchor (`[tasks](tasks/auth.md#login-screen)`) and citations written as `path/to/file.md › Heading`. Every referenced section is copied verbatim into the group's `scope/` folder, each with a header saying where it came from, plus a `SCOPE-INDEX.md` that lists the sections with an approximate token cost. A session reads the index first and opens only what it needs.
4. Pointers the app could not follow are **listed**, not silently dropped.
5. Your original folder is only read. Sessions never see it. If an original changes later, the dialog flags it and **Re-import** refreshes the copy.

### Open the group

**Open group** starts one Claude session per member, each in its own pane, titled by role. Each session is given:

- access to the **group folder only** (not the other repo, not your original scope), and
- a short pointer saying who it is: "you are the Frontend side of F01 Auth; read `GROUP.md` and the scope index first and open only what you need."

Opening the group again shows the running sessions instead of starting duplicates.

### See group status in the sidebar

The **Feature groups** section at the top of the sidebar shows one dot per group (most urgent session wins: needs input > working > idle), the combined count of uncommitted changes, and one line per role, such as `Frontend working · Backend needs input` (`not running` if that member has no group session open). Only the group's own Claude sessions count. Click a group to open it; **⋯** on hover offers Open group, Manage groups and Open folder.

### Hand work between sessions

While a group session is in front, the **group menu** (top bar) offers:

| Button | Does |
|---|---|
| Build the brief | Asks this session to write `BRIEF.md` |
| Record what I implemented | Asks the frontend session to write `IMPLEMENTED.md` |
| Record the API contract | Asks the backend session to write `CONTRACT.md` |
| Record a decision (ADR) | Asks this session to add a file to `decisions/` |
| Tell *role*… / Hand off to *role*… | Addresses the other side |

Each button **shows the text first**, then types it into the target session's input box **without sending it**. You read it there and press Enter. The text is one line pointing at group files, never file contents. The app warns if the target session is working or waiting for an answer, and tells you if that session is not open.

**Keep the ADRs…** copies the decisions folder to a folder you choose, never overwriting. Everything else in a group is scratch.

### Removing a group

Removing a group keeps its folder unless you ask to delete it.

---

## 9. Dev servers

The app can show which dev server is running in which worktree, however you started it (this app, VS Code, any terminal).

- Worktree rows show ports like `:3000` or `:5173`.
- The status bar lists the servers of the current worktree; click a port to open it in your browser.
- The **Servers** button in the sidebar footer lists servers across all worktrees.
- A worktree's **⋯** menu has **Open** and **Stop**. Stop sends a normal termination signal (SIGTERM) and only to a process the app currently attributes to that worktree.

![Running servers](screenshots/05-running-servers.png)

Detection is passive (it lists listening ports and matches each process's folder to a worktree). It piggybacks on the git refresh and never runs faster than every 5 seconds. The app does not start servers for you.

---

## 10. VS Code integration and workspaces

- **Open in VS Code** (status bar, worktree menu, or **⌘⇧O**) opens that worktree folder. The command is set in Settings (`code`, `code-insiders`, `cursor`).
- **Reopen on launch** (on by default) brings your tabs and splits back after you quit. A Claude tab or chat with a hollow dot has not started yet: open it and it resumes its conversation.
- **Workspaces** (the Workspaces button, saves and reopens your screen) let you save your current layout of sessions and reopen it later.

![Workspaces](screenshots/14-workspaces-dialog.png)

- **VS Code workspace file** (the ▦ button): pick two or more worktrees, a name and optionally a folder, and the app writes a `.code-workspace` file so one VS Code window shows them all. The target path is shown before anything is written; an existing file is never replaced unless you tick the box. The default folder is the app's own `workspaces` folder, never a repo.

---

## 11. Making the terminal comfortable to read

Everything here is in **Settings → Terminal** and applies live. Nothing changes until you choose it.

| Setting | What it does |
|---|---|
| Font, size, line height, letter spacing | Plain typography. 115–130% line height reads easier. |
| Theme | Terminal colours. **Reading** has brighter text and a raised "dim grey". |
| **Reading width** | Caps the text at N columns (60–200) and centres it. The terminal and Claude re-wrap to that width, so copied text is cleaner too. 0 = full width. |
| **Minimum contrast** | 1 = off. 4.5 lifts dim text to a readable level without recolouring everything. |
| **Use readable preset** | Sets font 14, line height 125%, the Reading theme, width 110, contrast 4.5 on. Press Save to apply. |

### Copying text cleanly

Claude's output is hard-wrapped and indented, which makes plain copies messy. **⌘⇧C** copies the selection "clean": it unwraps lines, removes the indent and box borders, and keeps code blocks. Turn on **Copy clean by default** to make plain ⌘C do the same.

### App themes

**Settings → Appearance** changes the whole app (sidebar, dialogs, diff and code colours), not just the terminal. Several presets are included.

| One Dark | Monokai | Solarized dark |
|---|---|---|
| ![](screenshots/10-theme-one-dark.png) | ![](screenshots/11-theme-monokai.png) | ![](screenshots/12-theme-solarized-dark.png) |

If you pick a terminal theme other than the default, it overrides the app theme for terminals only.

---

## 12. Settings reference

Open with **⌘,** or the gear in the sidebar footer. Every value is validated by the app on save; out-of-range numbers are clamped, and the range is shown under each field.

| Setting | Meaning | Applies |
|---|---|---|
| Auto-start Claude | Run `claude` when a worktree is opened | New terminals |
| Claude arguments | One per line, e.g. `--model` / `opus`. Added first to every Claude command | New terminals |
| Editor command | `code`, `code-insiders`, `cursor`. Letters, digits, `.`, `_`, `-` only | Live |
| Worktree folder | Absolute base path for new worktrees (default: sibling `<repo>-worktrees`) | Next worktree |
| Scrollback | Lines kept per terminal (default 10 000) | Live |
| Font size, family, line height, letter spacing | Terminal typography | Live |
| Cursor blink | Off by default: a blinking cursor costs CPU per visible terminal | Live |
| Status thresholds | *Quiet* (when Working ends), *Min work* (for the "finished" notification), *Echo* window | Live |
| Notifications | macOS notifications on/off | Live |
| Git refresh | How often expanded projects refresh git info (minimum 5 s, default 12 s; once a minute while another app has focus) | Live |
| Copy clean by default | Plain ⌘C copies clean | Live |
| App theme / Terminal theme | Colours | Live |
| Reading width / Minimum contrast | See section 11 | Live |
| **Keyboard** | App shortcuts and terminal keys | Live |
| **Tools → Check tools** | Re-checks git, claude, editor | n/a |

### Keyboard tab

- **App shortcuts**: click a field and press the new keys. They must include ⌘; built-in keys such as ⌘C and ⌘K are reserved; duplicates are refused.
- **Terminal keys**: map any combo to text typed into the terminal. Defaults: `Shift+Enter` newline in Claude, `⌘⌫` delete line, `⌘←` / `⌘→` line start / end. Combos with typing keys need a modifier.

Per-project settings live on the project row (⚙): the post-create command and the copy-into-worktree list.

---

## 13. Keyboard shortcuts

| Shortcut | Action |
|---|---|
| ⌘P | Go to file in the current worktree (`name:line` jumps to the line) |
| ⌘⇧P | Quick switcher (fuzzy search, "needs input" first) |
| ⌘1 … ⌘9 | Jump to the Nth visible worktree |
| ⌘⇧[ / ⌘⇧] | Previous / next worktree |
| ⌘T | New shell tab |
| ⇧⌘T | New Claude session in the current worktree |
| ⇧⌘G | Edit the files of the current worktree's group |
| ⇧⌘F | Search in the files of the current worktree |
| ⌥⇧←/→ | In Claude's prompt: select by word (then Backspace, ⌘X, ⌘C or type to replace) |
| ⌘⇧←/→ | In Claude's prompt: select to the line start / end |
| ⌘A | In Claude's prompt: select the whole prompt line |
| ⌘W | Close the current tab |
| ⌘N | New worktree |
| ⌘⇧O | Open worktree in VS Code |
| ⌘B | Show / hide the sidebar |
| ⌘K | Clear the terminal |
| ⌘\\ / ⇧⌘\\ | Split right (again to close the pane) / split down |
| ⌘J | Next session that needs input |
| ⇧⌘D | View changes (diff tab) |
| ⌘, | Settings |
| ⌘⇧C | Copy the selection clean |
| Two-finger swipe | Move focus between panes |
| ⇧Enter | Newline in Claude's input |

All app shortcuts can be changed in Settings → Keyboard. The app menu always shows the defaults.

---

## 14. What the app does and does not touch

| It does | It never does |
|---|---|
| Runs `git`, `claude` and your shell on your machine | Make network calls of its own (beyond the optional update check), send telemetry, or call any Claude API itself |
| Read `~/.claude/projects` (session titles, counts, latest reply) | Write, move or delete anything under `~/.claude` |
| Store its own settings in `~/Library/Application Support/Fanout/` (written atomically) | Change your repos except through worktree add/remove that you ask for |
| Write status hooks to a worktree's `.claude/settings.local.json`, after showing you the diff | Log or store terminal contents or prompts |
| Write group folders and workspace files in its own data folder | Rename branches or folders (renames are display-only) |

If the config file is damaged, it is renamed `config.json.corrupt-<time>` and a fresh one is used, with a notice.

---

## 15. Troubleshooting

| Problem | What to do |
|---|---|
| Banner says `claude`, `git` or the editor is not found | The app looks them up in your login shell. Fix your PATH in your zsh startup files, or the editor command in Settings, then **Settings → Tools → Check tools**. |
| "App is damaged" / cannot be opened | `xattr -dr com.apple.quarantine "/Applications/Fanout.app"` |
| Open in VS Code does nothing | Check `zsh -lic 'command -v code'`; set the editor command in Settings. |
| No notifications | System Settings → Notifications, find the app. Check Settings → Notifications is on and the project is not muted. |
| A session says Idle but is waiting for me | The prose-question case. Install status hooks (⚑) for exact status. |
| Status hooks show nothing | Hooks only apply to sessions started after installing and after accepting Claude's trust prompt. Restart the session. |
| New worktree is missing `.env` | Run **Copy local files from main** in the worktree's menu. If the file is not in the project's copy list (for example a `.env` in a subfolder), add it there first. |
| A worktree made elsewhere is missing | Press ↻ or focus the window. |
| Remove says the worktree has changes | Read git's message. Commit or stash, or choose Force remove. |
| Blank terminal after reinstalling dependencies | Run `npx electron-builder install-app-deps`. |
| Quit seems stuck | The app force-ends itself about 4 seconds after quit. If a stray helper remains: `pkill -f spawn-helper`. |
| zsh prints `_tags:comptags` errors at terminal start | Comes from your zsh startup files in any pty; not caused by this app. |

---

## 16. Glossary

| Term | Meaning |
|---|---|
| **Worktree** | An extra working folder of a git repo on its own branch, sharing one `.git`. Lets several branches be checked out at once. |
| **Session** | One run of Claude Code. Stored by Claude as a `.jsonl` file; resumable. |
| **Pane / tab** | A pane is a tile of the window; each pane holds tabs (terminals or viewers). |
| **Group** | One feature spread over several repos, with a shared notes folder. |
| **Scope** | Your product requirements documents (markdown). |
| **ADR** | Architecture decision record: a short note of a decision and why. |
| **Hook** | A command Claude Code runs on events; used here for exact status. |
| **Context** | The amount of text Claude can hold in mind for a session. |
