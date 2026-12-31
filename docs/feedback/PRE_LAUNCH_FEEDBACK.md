# Pre-launch feedback (collected over 2 weeks of daily use, December 2026)

This file keeps the original feedback word for word (Part 1), then groups it into work items (Part 2) and a suggested order (Part 3). Edit Part 2 and Part 3 as decisions are made; never edit Part 1.

---

## Part 1: original feedback (verbatim, do not edit)

The pasted list contained two image placeholders (`￼`). The two screenshots attached with it are saved here:

- `2026-12-sidebar-row-actions.png`: a sidebar worktree row (`update/csv-import`) where the hover actions (`+`, `⋯ More`) sit on top of the `±2 ↑1 ↓9` pills.
- `2026-12-worktree-name-error.png`: the New worktree dialog with Name `provider and specialties` and the error "Worktree name may only contain letters, digits, ".", "_", "-" and must start with a letter or digit".

![Sidebar row actions](2026-12-sidebar-row-actions.png)
![Worktree name error](2026-12-worktree-name-error.png)

```text
Feedback
- ￼
-  Buttons are cluttered.
- If we press cmd + shift + arrow left/right it adds a new detached worktree
-  When we click on the claude session, like if we do double tap or right click we should have options to arrange like to move to another sidebar pane.
- When we have split layout, it is hard to move one claude session to another view
- If we have two running session running inside one view, there is no option to split them.
- Even if the claude is not running, it still shows the loading on the session.
- ￼
- We should have option to set the claude model and autocompact from the UI
- Ap notifications are not working properly.
- When we are working inside one work tree, and we have 3 or more claude sessions, and if we have worked on 3 or more different things, there should be an option to see changes for each one of session separately, so we can review them easily.
- When we close a running claude session, if the servers are running, it should give modal to ask before closing
- Features like vscode like file searching, function and searching etc.
- Working on the one claude session and doing both the frontend and backend feature, having one claude session, with multiple agents would help to work fast on the features
- Build a habit for the code review, so it helps to go through the code
- For the app tree we can use graphify 
- Access to skills which are installed for repo, we can add them modify them
- Working on a feature is a bit hard, looking into files for the project and feature etc.
- Clicking a file in the claude cli should open in our fanout app not in vscode
- While viewing the code changes in the corktree files it should look like the vscode 
- Managing the servers that we run for each work tree is important, because it takes memory in the background, and puts pressure on the machine.
- We need to work on the memory optimization
- There are multiple node prcoessors are running, and they are taking too much memory
- We have to diagnose the memory optimisation
- We need to research about the harness, and how our app is working
- Does our app stands on the architecture decisions like the harness
- We have to prepare an MCP or anything that will give access to claude to work inside our tool, like creating new work trees etc
- Claude must be able to drive our app for small things.
- Login and logout just like the vs code extension

- there should be some way to review the code that we built inside the worktree
- UI is a little complex like it makes a little hard to go through files and navigate around
- we should have proper file searching, code searching just like the vscode
- we should have some proper ways to force the users to build a habit to understand the code what is going on ( this is a next level feature, which I want, so if there is anything built I would like to understand the whole code). We can do some research like how request comes and it goes through our code, which parts does what
```

Second batch (added later the same day):

```text
-when we create a worktree like dev from the existing branch, and later on we switch the branch in that worktree, and if now I try to create the worktree for the dev branch it doesn't allow even the name of that worktree is deleted.
- there should be a way to organize and manage the worktrees
- worktrees spins up a lot of servers, we have to optimize and manage them
- when we close a running worktree it closes the server for that worktree as well.
```

Third batch:

```text
- we need to add some animations, like the cat walks through and it then moves around the bottom bar
- if we set the timer for the rest, like after 1 hour I want a break or 5 minutes or 2 minutes, the cat will walk to the screen and will sleep, and then if we try to wake up then she will have a voice
- also for the notifications we should have sound, like if the claude needs us, it should have sound notification.
```

Fourth batch (given while planning A4):

```text
also I think for our app we have one place where all the worktrees will be deleted, and memory cleanup is super important, we can do one thing, for example of a PR is merged and for that worktree, or group relatd PRs are merged, we can give notification to user that you can remove this branch and worktree.
```

Fifth batch (2026-12-22, after the public release):

```text
when we create work trees it doesn't not copy the skills folder, if that is untrackked
```

---

## Part 2: grouped work items

Agreed plans for each item are in [PLAN.md](PLAN.md), under the same ID. Duplicates are merged; each item lists the original lines it covers. "Rule impact" names any `CLAUDE.md` rule the item would touch, because those need an explicit decision before coding.

### A. Bugs (fix first, small, need a repro)

| ID | Item | From | Notes |
|---|---|---|---|
| A1 | ⌘⇧← / ⌘⇧→ creates a detached worktree | "cmd + shift + arrow…" | Not an app shortcut in `shared/keybindings.ts`. Those keys are the prompt-selection keys in Claude terminals. Reproduce first: which pane had focus, Claude or shell tab. |
| A2 | Loading spinner shows when Claude is not running | "Even if the claude is not running…" | Status heuristics in `status/status.ts`. Need the state it happens in (claude exited to shell? session restored? hooks on/off?). |
| A3 | App notifications unreliable | "Ap notifications are not working properly." | Need specifics: none at all, late, duplicate, wrong worktree, or only with hooks off. |
| A4 | Cannot create a worktree for `dev` again after the old `dev` worktree switched to another branch | "when we create a worktree like dev from the existing branch…" | Likely causes: the folder `dev` still exists (it is the same worktree, now on another branch), or git still has stale worktree metadata for it (needs `git worktree prune`). Capture the exact error text. Fix should show the real reason and offer a valid way out (other folder name, or prune when the folder is gone). |
| A5 | Closing a running worktree stops its servers | "when we close a running worktree it closes the server for that worktree as well." | Unclear whether this is a bug report (servers should keep running) or a wish (closing should stop them). See open questions. Related to B3 and E2. |

### B. Quick UX wins (clear shape, a day or less each)

| ID | Item | From | Notes |
|---|---|---|---|
| B1 | Sidebar row hover actions overlap the `±2 ↑1 ↓9` pills | "Buttons are cluttered.", screenshot 1 | The rule says actions overlay the row; fix is to hide the pills while hovering, or give the overlay a solid background. Row height stays fixed. |
| B2 | Worktree name with spaces is rejected | screenshot 2 | Turn the typed name into a valid folder name as you type (`provider and specialties` → `provider-and-specialties`) and show the result, instead of an error after submit. Validation in `git.ts` stays as is. |
| B3 | Ask before closing a Claude session while the worktree has running servers | "When we close a running claude session, if the servers are running…" | Servers belong to the worktree, not the session (`servers.ts` maps by cwd). Decide: ask only when it is the last terminal of that worktree, or always. |
| B5 | Sound when Claude needs you | "for the notifications we should have sound…" | Setting (on/off, pick a sound), played once per "needs input" event, not repeated. Check alongside A3 (notifications unreliable). |
| B4 | Model choice from the UI | "set the claude model and autocompact from the UI" | `--model` can go through `claudeArgs` / `buildClaudeCommand` (per project or per new session). |

### C. Pane and session management (one design, medium size)

| ID | Item | From | Notes |
|---|---|---|---|
| C1 | Right-click / double-click menu on a session tab: move to pane, split right/down, rename, close | "When we click on the claude session…" | All layout lives in `lib/panes.ts`; terminals stay mounted. |
| C2 | Move a session between split panes easily (drag tab to pane) | "When we have split layout, it is hard to move…" | Same feature as C1, with drag and drop. |
| C3 | Split two sessions that share one pane into two panes | "If we have two running session running inside one view…" | Same feature as C1. |

### D. Code navigation and review (needs a plan; biggest user-facing value)

| ID | Item | From | Notes |
|---|---|---|---|
| D1 | File search (quick open by name across the worktree) | "vscode like file searching", "proper file searching" | `files:list` already gives the tree; fuzzy matching exists in `lib/fuzzy`. Smallest part of D. |
| D2 | Code search (text across files) and symbol search (functions) | "function and searching", "code searching just like the vscode" | Needs a decision: bundle ripgrep, use `git grep` (already allowed through `git.ts`), and whether to add symbol search (tree-sitter or LSP, large). |
| D3 | Open files clicked in Claude's output in the Fanout Files pane instead of VS Code | "Clicking a file in the claude cli should open in our fanout app" | `link:open` already validates the path; add a setting "open links in: Fanout / editor" and jump to line. |
| D4 | VS Code-like diff while viewing changes in Files | "While viewing the code changes in the corktree files…" | Diff pane already uses VS Code colours. Likely wanted: changed-line markers in the editor gutter and an inline diff view inside the Files pane. Confirm with a screenshot of what feels wrong. |
| D5 | Changes per Claude session in one worktree | "When we are working inside one work tree, and we have 3 or more claude sessions…" | Hard: sessions share one working tree. Candidate: read the files each session edited from its transcript (`claude/sessions.ts`, read-only, already allowed) and filter the diff to those files. Overlapping edits cannot be split exactly; the plan must say so. |
| D6 | Code review flow per worktree | "Build a habit for the code review", "some way to review the code that we built inside the worktree" | E.g. mark files as reviewed, review checklist, "not reviewed yet" badge before merge. Builds on D4/D5. |
| D7 | Simpler navigation through files and features | "Working on a feature is a bit hard…", "UI is a little complex…" | Needs a short UX audit first (what are the 5 most common paths, how many clicks each). Probably solved partly by D1–D3. |
| D8 | Understand-the-code mode (next level) | "proper ways to force the users to build a habit to understand the code…", "For the app tree we can use graphify" | Research item: request-flow walkthroughs, module maps, quizzes. Check what graphify is and its licence before planning. |

### E. Resources and memory (diagnose before building)

| ID | Item | From | Notes |
|---|---|---|---|
| E1 | Measure memory: which processes, how much, who owns them | "memory optimization", "multiple node prcoessors", "diagnose the memory optimisation" | Separate: Electron's own processes, each `claude` CLI (node), MCP servers Claude spawns, dev servers. Output: a short report with numbers before any change. |
| E2 | Better server management across all worktrees | "Managing the servers that we run for each work tree…", "worktrees spins up a lot of servers, we have to optimize and manage them" | Running strip and stop already exist. Add per-server memory/CPU and a "stop all idle servers" action. Depends on E1. |

### H. Worktree organisation

| ID | Item | From | Notes |
|---|---|---|---|
| H1 | Organise and manage worktrees | "there should be a way to organize and manage the worktrees" | Needs a short spec: pin, archive/hide, sort, filter by status, bulk remove of merged worktrees, a single "all worktrees" overview. Groups already exist; decide how this relates to them. Ties into D7 (UI too complex). |
| H2 | One place to clean up worktrees, and a prompt to remove a worktree (and branch) once its PR, or all PRs of its group, are merged | fourth batch | Frees memory and disk. Merge detection must respect the no-network rule (see PLAN.md). Ties into H1, E2, A4 case 2. |

### I. Delight and wellbeing (the cat)

| ID | Item | From | Notes |
|---|---|---|---|
| I1 | A cat that walks in and moves around the bottom (status) bar | "we need to add some animations, like the cat walks through…" | Must cost ~nothing when idle (performance rule: no busy loops; CSS animation, paused when the window is hidden), off switch in Settings, respects macOS "Reduce motion". Art and sound must be original or properly licensed. |
| I2 | Break timer: after a chosen time (e.g. 1 h, 5 min, 2 min) the cat walks onto the screen and sleeps; waking her plays a sound | "if we set the timer for the rest…" | One timeout per break (no polling). Needs a spec: where the timer is set, whether it pauses when the Mac sleeps, whether the sleeping cat blocks work or just sits on top, how "waking" works (click). Builds on I1. |


### J. Worktree setup

| ID | Item | From | Notes |
|---|---|---|---|
| J1 | A new worktree does not get the untracked skills folder (`.claude/skills`), so Claude there lacks the project's skills | fifth batch | Git only checks out tracked files, so an untracked or ignored `.claude/skills` is missing. The per-project "Copy into new worktrees" list (`Project.copyPaths`, default `.env*`) already accepts folders such as `.claude`, so a manual workaround exists. Open: should the default also offer `.claude/skills` when the folder exists in the main checkout, or only show it as a suggestion in the create dialog? Confirm which of `.claude/skills`, `.claude/rules`, `.claude/settings.local.json` should be proposed. |

### F. Claude integration (needs a plan and rule decisions)

| ID | Item | From | Notes / rule impact |
|---|---|---|---|
| F1 | Auto-compact setting from the UI | "set the claude model and autocompact" | Auto-compact lives in Claude's settings. Rule: the app never writes under `~/.claude`. Options: write it to the worktree's `.claude/settings.local.json` the same way hooks are applied (diff shown, opt-in), or leave it. |
| F2 | Let Claude drive the app (create worktrees, open panes) via MCP | "prepare an MCP…", "Claude must be able to drive our app for small things." | Large. Local only (stdio or unix socket, no network). Every action must go through the same validation as IPC (`knownWorktree()` etc.) and probably ask the user before anything that creates or deletes. Needs its own design doc. |
| F3 | Multiple agents in one session (frontend + backend in parallel) | "having one claude session, with multiple agents…" | Claude Code already has subagents. Research whether this needs app work at all, or only a preset/guide (and maybe showing subagent activity in the status). |
| F4 | View, add and edit the repo's skills | "Access to skills which are installed for repo…" | Repo skills are in `<worktree>/.claude/skills/`, editable through the Files pane today. Possibly a "Skills" filter or panel. Never edit `~/.claude/skills` (rule). |
| F5 | Login / logout like the VS Code extension | "Login and logout just like the vs code extension" | The app has no auth today; the CLI owns it. Option: a menu item that runs the CLI's own login/logout in a terminal. Rule: no Claude API, no network from the app. |

### G. Research and architecture

| ID | Item | From | Notes |
|---|---|---|---|
| G1 | Research the Claude Code harness and how Fanout uses it | "We need to research about the harness…" | Output: a doc in `docs/` (how sessions, hooks, status and transcripts are used). |
| G2 | Check Fanout's architecture against the harness's design decisions | "Does our app stands on the architecture decisions like the harness" | Follows G1; compare with `ARCHITECTURE.md`, list gaps. |

---

## Part 3: suggested order

1. **Bugs A1–A5.** Need repro details first (see open questions).
2. **Quick wins B1–B5 and D1, D3.** Small, visible, no rule changes.
3. **Pane management C1–C3** as one feature.
4. **Diagnose E1**, in parallel with step 3. It decides E2.
5. **Plans (one short design doc each), before any code:** D2 + D4 (search and diff), D5 + D6 (per-session review), H1 (worktree organisation), F2 (MCP), F1 (auto-compact).
6. **Later / research:** D7 UX audit, D8, F3, F4, F5, G1, G2, I1–I2 (the cat).

Decided 2026-12-17: the goal is improving the app, not the launch, so there is no launch-blocker list. Work goes group by group: plan a group of related items, build and commit it, then plan the next (see [PLAN.md](PLAN.md)).

## Open questions

1. A1: when ⌘⇧←/→ made a detached worktree, was focus in a Claude terminal, a shell tab, or the sidebar?
2. A2: was Claude exited (back at the shell prompt), or was the tab restored from a workspace?
3. A3: what exactly goes wrong with notifications (none, late, duplicate, wrong name)? Are status hooks on?
4. B3: ask on closing any Claude session of a worktree with servers, or only the last terminal of it?
5. D4: which view should look like VS Code: the Diff pane, or the Files editor showing changed lines?
6. D8: which "graphify" is meant (link)?
7. (Dropped: no launch-blocker list.)
8. A4: what is the exact error text, and does the old `dev` folder still exist on disk?
9. A5: when a worktree is closed, should its servers keep running or stop? If stop, ask first (like B3)?
10. I1/I2: should the sleeping cat block the screen (a forced break) or just sit there as a reminder?
