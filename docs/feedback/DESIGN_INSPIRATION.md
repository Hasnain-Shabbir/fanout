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
