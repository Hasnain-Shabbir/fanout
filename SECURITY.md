# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

Use GitHub's private reporting: **Security → Report a vulnerability** on this repository. I will acknowledge it within a few days and keep you updated until it is fixed. Please give a way to reproduce it and the version (Fanout → About, or the file name of your download).

## Supported versions

Only the latest release gets fixes. Fanout is a one-person project, so please be patient.

## What Fanout does and does not do

Fanout runs on your machine and talks to nothing by default. The rules that keep it that way are in [CLAUDE.md](CLAUDE.md) and [ARCHITECTURE.md](ARCHITECTURE.md):

- No telemetry. The only network call is the optional update check (off by default): one `GET` to the GitHub Releases API that reads the latest tag.
- It only **reads** `~/.claude/projects` and never writes under `~/.claude`.
- Every git call goes through `execFile` with an argument array; every IPC handler validates the worktree path.
- Terminal contents and prompts are never logged or stored.

A bug that breaks one of these rules is a security bug. Please report it the same way.

## Unsigned builds

Releases are not code-signed or notarized yet, so macOS shows a warning on first launch. Verify your download against `SHA256SUMS` on the release page before opening it.
