# AGENTS.md

This file is for coding agents that do not read `CLAUDE.md` automatically (Cursor, Codex, etc.).

**`CLAUDE.md` is the single source of truth for this project's rules. Read it fully before changing anything, and follow it exactly.** Then read `SCOPE_OF_WORK.md`, `README.md` and `ARCHITECTURE.md`. Do not copy rules into this file; they would drift.

Agent-environment notes (the rules themselves are in CLAUDE.md):
- Commands: `npm test`, `npm run typecheck`, `npm run e2e` (builds first), `npm run e2e:packaged`, `npm run e2e:dev`.
- The e2e tests launch real Electron windows and ptys. Run them in a normal shell, not a sandboxed one. If your terminal tool times out, run the command in the background and poll its output; a killed run can leave stray `spawn-helper` processes (`pkill -f spawn-helper`).
- Never point tests at real repos, the real config (`~/Library/Application Support/wt-claude`) or `~/.claude`. Use the e2e harness (throwaway repo, `WT_CLAUDE_DATA_DIR`, `WT_CLAUDE_SESSIONS_DIR`, fake `claude`).
- Stop at the end of the milestone you were given and report: how to launch, what you verified, what you could not verify.
