# Testing kit

Everything you need to try every feature of the app by hand, safely.

| File | What it is |
|---|---|
| [SCOPE_OF_WORK.md](SCOPE_OF_WORK.md) | What the dummy app and test situations are, and why |
| [TEST_PLAN.md](TEST_PLAN.md) | ~150 numbered cases with steps and expected results, plus a results log |
| `setup-playground.mjs` | Builds the dummy repos, worktrees and scope documents |
| `sandbox.mjs` | Starts the app with throwaway config and sessions, and a scripted fake `claude` |

## 1. Build the playground (once)

```bash
node testing/setup-playground.mjs              # creates ~/wt-playground
node testing/setup-playground.mjs ~/somewhere  # or choose a folder
```

It refuses to run in a non-empty folder and touches nothing outside it. Needs only `node` and `git`; no network and no `npm install`.

**Reset:** `rm -rf ~/wt-playground` and run it again.

## 2. Run the app against it

You need a built app: `npm run package` (creates `dist/mac-arm64/WT Code.app`) or an installed `/Applications/WT Code.app`.

```bash
node testing/sandbox.mjs                 # FAKE claude (free, scripted)
node testing/sandbox.mjs --real          # REAL claude, still a sandboxed app config
node testing/sandbox.mjs --reset         # wipe the sandbox's app config and sessions, then start
node testing/sandbox.mjs --playground ~/somewhere --app "/path/to/WT Code.app"
```

The sandbox sets `WT_CLAUDE_DATA_DIR` and `WT_CLAUDE_SESSIONS_DIR`, so:

- your real app config (`~/Library/Application Support/wt-claude`) is **not** used or changed,
- the app does not read `~/.claude/projects` (it reads fake sessions the script wrote for `busy-feature`),
- the app starts empty: adding the projects is part of the test (P1, P2).

Your normal `WT Code` can stay installed and untouched. If it is running, quit it first so the two do not share a window or dock badge.

### The fake claude

In a Claude tab of the sandbox, type `help`:

| Type | Does |
|---|---|
| `work` | Spinner for 12 s, then done (Working → Idle, "finished" notification) |
| `ask` | A permission prompt (Needs input) |
| `bell` | A terminal bell (Needs input) |
| `md` | Markdown in a code fence (markdown styling, copy button) |
| `diff` | A diff code block |
| `link` | `file:line` links, one of which must not be clickable |
| `long` | Very long lines (reading width) |
| `exit` | Exit code 3 (Session ended bar) |

It prints the arguments it was started with, which is how you verify `--resume`, `--continue`, `--add-dir` and the role text in the group cases. It also answers the Context breakdown with a sample report.

Not covered by the fake: status hooks (it never runs hooks), the Reply tab (needs a real session file), real resume, and anything about what Claude actually says. Those cases are tagged **[R]** and need `--real`.

## 3. Work through the plan

Open [TEST_PLAN.md](TEST_PLAN.md) and go section by section. Suggested order for a first pass:

1. Sections 1-3 (projects, worktrees, terminals) with the fake: 20 minutes.
2. Section 5 (status and notifications) with the fake.
3. Section 8 (Groups) with the fake, then once with `--real` for G20, G21, G28.
4. Everything else.

## 4. Handy commands while testing

```bash
git -C ~/wt-playground/acme-api worktree list      # what git thinks the worktrees are
git -C ~/wt-playground/acme-api-worktrees/busy-feature status -sb
~/wt-playground/start-servers.sh <api-dir> <web-dir>   # ports 4001 and 5174
ls "$(ls -d ~/wt-playground/_sandbox/data)"        # app config (config.json) and group folders
ps aux | grep -E 'claude|spawn-helper|WT Code' | grep -v grep   # orphan check after quitting
```

## 5. Reporting problems

Fill in the log at the end of `TEST_PLAN.md`: case id, what happened, what you expected, severity (blocker / annoying / nice-to-have). The expected results for ordinary flows come from the README and `CLAUDE.md`. Cases that probe edge behaviour (for example G3, G5, G10, G12, G31, P4) say "expect a clear message / no crash"; if the app does something else sensible, note it rather than calling it a failure, and decide whether the wording or behaviour should be specified.
