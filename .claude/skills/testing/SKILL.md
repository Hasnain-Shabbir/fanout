---
name: testing
description: How to test changes in this repo: unit tests with vitest, e2e with the Playwright harness, fixtures, what never to touch. Use when writing or fixing a test, adding a feature or bug fix, or deciding which checks to run.
---

# Testing

## Which test
| Change | Test |
|---|---|
| Pure logic (validation, parsing, layout, status rules) | vitest, file next to the code (`x.ts` + `x.test.ts`) in `shared/` or `renderer/src/lib/` or `main/<area>/` |
| fs or git helper | vitest with a temp dir or throwaway repo (see `main/git/git.test.ts`), never your real repos |
| UI flow, IPC end to end | a flow in `e2e/` using `e2e/harness.mjs` |

Keep logic pure and clock-injected so it can be tested without Electron (`status/status.ts` is the model).

## Rules
- Test behaviour through the public interface, not internals. Expected values come from a literal or the spec, never recomputed the way the code does.
- Write the failing test first for a bug fix; make sure it fails for the right reason.
- Never use real repos, the real config (`~/Library/Application Support/Fanout`), `~/.claude`, or the network. e2e creates its own throwaway repo, `FANOUT_DATA_DIR`, `FANOUT_SESSIONS_DIR`, fake `claude` and `code`. Extend `harness.mjs` rather than pointing a test elsewhere.
- Test the bad input, not only the good path (refused paths, malformed JSON, out-of-range numbers).

## Commands
- Always: `npm run typecheck`, `npm test` (also enforces the 400-line cap).
- UI or main-process changes: `npm run build` then `npm run e2e` (hidden windows, does not steal focus). Run it when a change needs it or when asked, and say so in the PR.
- `npm run e2e:packaged` only for packaging changes.
- Read the real output. Report failures as failures; do not claim a pass you did not see.
