# Changelog

All notable changes to Fanout. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0]

First public release.

- One real `claude` CLI per git worktree, in embedded terminals, with a project and worktree sidebar.
- Per-session status (working, needs input, idle), macOS notifications and a dock badge.
- Split panes, quick switcher, diff pane, files pane, reply pane, dev-server detection per worktree.
- Feature groups: one feature across several repos with shared notes and handoff prompts.
- Opt-in status hooks, VS Code workspace files, session history from `~/.claude/projects` (read-only).
- Opt-in update check (off by default).

### Upgrading from the pre-release build

- The app data folder moved from `wt-claude` to `Fanout`. Your settings are copied once on first start; the old folder is left untouched.
- If you installed status hooks before, apply them once again from the project's hook button: the hook script was renamed.
