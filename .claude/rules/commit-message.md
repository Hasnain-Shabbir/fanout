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

When Claude wrote or substantially shaped the change, end the commit message with one blank line and exactly this trailer, nothing else:

```
Co-Authored-By: Claude <noreply@anthropic.com>
```

One line, no "Generated with Claude Code" text, no emoji, no model version. Omit it for commits Claude did not touch. PR descriptions carry no attribution (see `pr-description.md`).

## Before committing

- Stage only the files for that commit (`git add <paths>`), never `git add -A`.
- Never commit secrets, `.env*`, `node_modules`, `out/`, `dist/`.
- Only commit or push when the user asks.
