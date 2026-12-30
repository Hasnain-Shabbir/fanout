# Look and effects

Asked on 2026-12-30: use these kinds of gradients and effects in the app, the chat and the landing page. The reference images are other people's designs, so they are kept only on the maintainer's machine, in `docs/inspiration/` (not in git).

## Chat
| Reference | What to take |
|---|---|
| 1. Glow over a dark horizon | Empty chat: a soft accent glow behind a centred title, the message box on it, suggestion chips below |
| 2. Message box states | Rounded box with a soft shadow; model picker pill; mic button; Send turns into Stop; a "drop here" state for files; a recording state with timer, pause and confirm; `@` to tag files |
| 3. Dark conversation | Quiet "Thought / Viewed / Generating" lines, context chips above the box, a jump-to-bottom button |

## App
| Reference | What to take |
|---|---|
| 4. Progress checklist | Spinner, ticked and pending steps for Claude's task list and for creating a worktree. A progress bar only where the total is known |
| 1, 5. Accent glows | Empty screens and dialogs |

## Landing page
| Reference | What to take |
|---|---|
| 5. Large headline | Big headline with one italic serif line, accent glow, the product screenshot rising out of it |

## Rules for building it
- Colours are theme variables, defined in every app theme, so the glow follows the theme.
- Gradients stay still. Motion only while something is happening, and it respects reduced motion. Idle CPU stays near zero.
- Fonts are bundled with the app; nothing is loaded from the network.

Goes with A1 (brand animations), C3 (mic) and the chat items in [NEXT_BATCH.md](NEXT_BATCH.md).

## Sidebar and organising (added 2026-12-30)
Reference 6: the Athas editor's GitHub sidebar, [on Collect UI](https://collectui.com/designs/code-editor-ui-design-inspiration/6d0ff77c-7ca8-4f51-9c6b-6bf7968d684c), by [@athasdev](https://x.com/athasdev). Video and frames are in `docs/inspiration/`.

| What it does | For Fanout |
|---|---|
| A few icon tabs at the top of the sidebar; only the active one shows its name | Projects, Explorer and Changes as these tabs |
| Every list has the same header: search, add, filter | One header for every sidebar view |
| A filter menu (all, in progress, successful, failed) | Filter sessions: all, needs you, working, idle (goes with N3) |
| Rows are a title with small grey chips under it | Worktree rows with branch, account and changed-file chips |
| The list stays while the chosen item opens beside it | Already how files and changes open; keep it everywhere |
| Details as small labelled cards, then a list of steps with ticks | Worktree details, and Claude's task progress |
| Rounded, separate panels with a soft hover highlight | Sidebar and main area |

The GitHub lists themselves (pull requests, issues, actions) are not part of this: they would need network access, which the app does not use.
