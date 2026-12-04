# Coding standard

The short version of what reviewers check. The full rules are in [CLAUDE.md](CLAUDE.md); the module map is in [ARCHITECTURE.md](ARCHITECTURE.md). Repo-specific checklists for Claude Code live in [`.claude/skills/`](.claude/skills/README.md) and are good reading for people too.

## Shape of the code

- **Files stay under 400 lines** (`.ts`, `.tsx`, `.css`, `.mjs`, tests). `npm test` fails otherwise. Split by feature (a hook, a component, a `lib/` helper), never by cutting a function in half.
- **Where code goes:** `src/main` (Electron main, one IPC file per domain), `src/preload` (the only bridge), `src/renderer/src/features/<name>/` (one folder per feature), `src/shared` (pure code used by both sides, with tests), `renderer/src/lib` (pure renderer helpers).
- **Reuse first.** Search for an existing helper before writing one. Never copy a function; move it to the shared place.
- **TypeScript strict.** `npm run typecheck` is clean. No `any` to silence an error; narrow instead.
- **Pure logic is tested.** Status heuristics, parsers and validators are pure functions with unit tests; the clock is passed in.

## Safety rules that never bend

- Git runs only through `execFile('git', args)` in `git/git.ts`. No shell strings. Values starting with `-` are rejected; paths come after `--`.
- Every IPC handler goes through `handle()` and checks the sender; any handler taking a worktree path validates it with `knownWorktree()`.
- Short-lived child processes go through `limited()`.
- Every setting goes through `sanitizeSettings`. Main is the authority; the renderer only shows inline errors.
- The renderer has no Node access (`contextIsolation`, `sandbox`). New channels are added to preload explicitly.
- No terminal text or prompts in logs, config or notifications. No network beyond the opt-in update check. Nothing written under `~/.claude`.

## Style

- Comment only what the code cannot say: a constraint, an invariant, a security reason. No narration, banners or commented-out code.
- Colours only from theme CSS variables. One icon family for chrome (lucide).
- Names say what a thing is. Small functions, early returns, no clever one-liners.
- Errors carry the real message to the UI (`{ ok, error }`), and never throw out of a poll path.

## Process

- One logical change per commit and per PR; format `type(scope): message`; commits signed off (`git commit -s`).
- Behaviour-preserving refactors keep `npm test`, `npm run typecheck` and `npm run e2e` green.
