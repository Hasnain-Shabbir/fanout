# Contributing to Fanout

Thanks for helping. Fanout is a small macOS app (Electron, Vite, React, TypeScript) that runs one real `claude` CLI per git worktree. Please read [CLAUDE.md](CLAUDE.md) (the rules that must not break) and [ARCHITECTURE.md](ARCHITECTURE.md) (where things live) before a larger change.

## Flow

1. Open an issue first for anything bigger than a small fix, so we agree on the behaviour.
2. Fork the repo and branch from **`staging`** (never from `main`).
3. Make one logical change per pull request. Open the PR **into `staging`**. `main` only receives `staging → main` pull requests from the maintainer.
4. Keep CI green. A maintainer reviews, then merges into `staging`; releases are cut from `main`.

## Set up

```bash
npm install          # also rebuilds node-pty for Electron
npm run typecheck    # must be clean
npm test             # file-size check + unit tests
npm run e2e          # builds, then drives the real app in hidden windows (optional but welcome)
```

Use npm only. Never test against your real repos or config: the e2e harness and unit tests use throwaway repos and `FANOUT_DATA_DIR`. See [CODING_STANDARD.md](CODING_STANDARD.md) for the code rules.

## Commits and PR title

Format: `type(scope): message`, imperative, lowercase, no trailing period.

```
feat(git): add worktree create and remove
fix(pty): kill shell on window close
```

Types: `feat fix update refactor perf style test docs build ci chore revert`. The PR title uses the same shape; CI checks it.

## Sign your commits (DCO)

Every commit needs a `Signed-off-by` line, which certifies the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change or have the right to submit it under the MIT licence.

```bash
git commit -s -m "fix(pty): kill shell on window close"
```

CI fails a PR with unsigned commits. Fix with `git rebase --signoff staging` and push again.

## Pull request checklist

- [ ] `npm run typecheck` and `npm test` pass
- [ ] No source file over 400 lines
- [ ] New IPC channel: added to preload and to the table in ARCHITECTURE.md, goes through `handle()`
- [ ] New setting: validated in `shared/settingsValidation.ts`, with tests
- [ ] No new network calls, timers or writes outside the documented places

## Reporting security issues

Do not open a public issue. See [SECURITY.md](SECURITY.md).

## Conduct

Be kind. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
