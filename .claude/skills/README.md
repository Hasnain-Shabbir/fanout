# Project skills

Skills here are loaded by Claude Code when you work in this repo. They are short, specific to Fanout, and cite the rules in `CLAUDE.md` (the source of truth; skills never replace it).

| Skill | Use it when |
|---|---|
| `code-quality` | any change: reuse, naming, comments, scope, before committing |
| `code-patterns` | adding a setting, hook, component, helper or IPC channel |
| `architecture` | deciding where code belongs and which layer may import what |
| `electron-security` | IPC, paths, child processes, window and navigation code |
| `error-handling` | anything that can fail, and how the failure reaches the user |
| `performance` | timers, polling, buffers, listeners, idle CPU, memory |
| `testing` | writing tests and choosing which checks to run |
| `refactoring` | moving or splitting code without changing behaviour |
| `code-review` | reviewing a diff or PR, or self-reviewing before opening one |
| `file-size` | keeping every source file at or under 400 lines |
| `typescript-advanced-types` | complex generic and conditional types |

## Optional external skills

Not copied into this repo: several depend on their own set-up skills or config, and licences differ. Install them from their own repositories if you want them:

- [mattpocock/skills](https://github.com/mattpocock/skills) (MIT): `tdd`, `code-review`, `codebase-design`, `diagnosing-bugs`, `pr`. Some expect you to run their `setup-matt-pocock-skills` first.
- [obra/superpowers](https://github.com/obra/superpowers) (MIT): test-driven development, systematic debugging, verification before completion, code-review requests.
- [trailofbits/skills](https://github.com/trailofbits/skills) (CC-BY-SA-4.0): security review skills such as differential review. Install as a plugin; do not copy them into an MIT repo.
- Claude Code's own `/security-review` and `/code-review` commands need no install.

Check each skill before you run it: a skill is instructions your agent follows, and some can run scripts.
