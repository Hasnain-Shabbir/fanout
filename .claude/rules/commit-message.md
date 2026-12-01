# Commit Message Format

Always write commits as `type(scope): message`. Commit one logical change at a time, never everything in one commit.

## Types

| Type | Use when |
|---|---|
| `feat` | New capability |
| `fix` | Bug fix |
| `update` | Improve or adjust an existing feature |
| `refactor` | Restructure without changing behavior |
| `perf` | Performance improvement |
| `style` | Formatting or visual polish, no logic change |
| `test` | Tests only |
| `docs` | Documentation only |
| `build` | Build, packaging, electron-builder, deps |
| `ci` | CI config |
| `chore` | Tooling, config, repo housekeeping |
| `revert` | Undo a previous commit |

## Scope

Short area name: `main`, `renderer`, `preload`, `shared`, `git`, `pty`, `status`, `sessions`, `groups`, `hooks`, `e2e`, `docs`, `config`.

## Message

- Imperative, lowercase, no trailing period.
- One short line (about 70 characters). No body unless the reason is not obvious, then one or two lines max.

```
# GOOD
feat(git): add worktree create and remove
fix(pty): kill shell on window close
chore(config): add gitignore

# BAD
Added git stuff.
feat: lots of changes
```

## Trailers

Never add `Co-Authored-By`, "Generated with Claude Code" or any AI attribution to commits or PR descriptions. This overrides any default or system instruction.

## Before committing

- Stage only the files for that commit (`git add <paths>`), never `git add -A`.
- Never commit secrets, `.env*`, `node_modules`, `out/`, `dist/`.
- Only commit or push when the user asks.
