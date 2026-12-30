# Spaces: work and personal side by side

Asked on 2026-12-30, and the most important problem to solve: keep a personal and a company Claude account apart and organised, switch between them like organisations in Slack, run both at once, tell them apart by a logo, and set up each one from the app.

## Today
A project can be given its own Claude account (Settings, then Project settings). Sessions of different accounts already run side by side in one window, with a name badge. Missing: grouping, hiding, logos and setup from the app.

## The idea
A **space** has a name, a logo (a picture, or a letter on a colour), one Claude account and its own projects. A narrow strip of logos at the far left switches between them, plus an "All" view.

- Switching only changes what is shown. Sessions in hidden spaces keep running.
- A hidden space shows on its logo when a session needs input, and notifications name it.
- The space's colour appears on tabs and the status bar, so it is clear where you are typing.

## Stages
| # | What | Notes |
|---|---|---|
| P1 | Spaces, logo strip, move projects between spaces, badges for hidden sessions | Builds on per-project accounts |
| P2 | Set up an account from the app: create its folder, sign in (a terminal running Claude's own login), show whether it is signed in, list its connectors, plugins and skills | The app never reads or stores credentials, and does not edit files in an account folder |
| P3 | Per space: git name and email, and GitHub CLI login, so commits and pull requests go out as the right person | |
| P4 | Open a space in its own window | |

## Why not two copies of the app
Both copies would save to the same settings file and overwrite each other's changes. A second window inside one app gives the same result safely (P4).

## Rules this changes
P2 runs `claude` without a terminal to ask whether an account is signed in (`claude auth status`). Today only the context view does that.

## To decide
- One window with a logo strip (recommended), or a window per space from the start?
- Should "hidden" mean only out of sight (recommended), or also no notifications from that space?
