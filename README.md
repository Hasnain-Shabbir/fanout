<div align="center">

<img alt="Fanout logo" src="build/icon.png" width="96" height="96">

# Fanout

**Many sessions. One view.**

A macOS app that runs one real Claude Code session per git worktree, and shows you which ones are working, which need you, and what each one changed.

[Download](https://github.com/Hasnain-Shabbir/fanout/releases/latest) · [User guide](docs/USER_GUIDE.md) · [Reference](docs/REFERENCE.md) · [Architecture](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

![Fanout showing the diff of a worktree next to its Claude sessions](docs/screenshots/06-diff-unified-vscode-colours.png)

</div>

> Unofficial. Fanout is an independent open-source project and is not affiliated with or endorsed by Anthropic. "Claude" is a trademark of Anthropic.

## The problem

Claude Code is happiest when you give each task its own git worktree. Soon you have four of them open: a feature, a bug fix, a dependency bump, a refactor. In a pile of terminal tabs you cannot tell which session is still working, which one stopped to ask you a question ten minutes ago, and which one changed forty files.

Chat-style wrappers fix that by replacing the CLI. Fanout does not. It runs the real `claude` in real terminals and only adds the layer that tells you what each session is doing.

## What you get

- **One window, every session.** Projects and worktrees in a sidebar. One click opens a terminal in that folder running `claude`. Switch away and it keeps running.
- **Status you can trust at a glance.** Each session is *working*, *needs input*, *idle* or *exited*. macOS notifications and a dock badge tell you when one needs you, without ever including your prompts.
- **Know what changed.** A read-only diff pane (uncommitted, or the branch against its base), git indicators per worktree, and the dev-server ports each worktree is running.
- **Split view.** Tile terminals, diffs and files side by side, and jump with ⌘⇧P or ⌘1…⌘9.
- **Feature groups.** Work one feature across several repos at once (say frontend and backend), with shared notes and handoff prompts that you read before they are sent.
- **Quick look, not an IDE.** A files pane, a read-only view of Claude's latest reply, and one click to open the worktree in VS Code.
- **Your history, read-only.** Past sessions from `~/.claude/projects`, resumable in a click.

More detail: [docs/REFERENCE.md](docs/REFERENCE.md) and the [user guide](docs/USER_GUIDE.md).

## Install

1. Download the DMG for your Mac from the [latest release](https://github.com/Hasnain-Shabbir/fanout/releases/latest): `arm64` for Apple Silicon, `x64` for Intel (Intel is experimental).
2. Optionally check it: `shasum -a 256 -c SHA256SUMS` next to the file.
3. Drag **Fanout** to Applications.
4. The app is **not code-signed yet**, so macOS blocks the first launch. Open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**. Or, in Terminal: `xattr -dr com.apple.quarantine /Applications/Fanout.app`.

You need `git` and a logged-in [`claude`](https://docs.claude.com/en/docs/claude-code) on your `PATH`. VS Code (`code`) is optional. On first start Fanout checks all three and tells you what is missing.

### Build from source

```bash
npm install
npm run install-local     # builds an unsigned app and copies it to /Applications
```

Needs Node 20+ (built on 24) and the Xcode Command Line Tools.

## A 60-second tour

1. **Add project** and pick a git repo.
2. **＋** on the project creates a worktree: a new branch, or an existing one.
3. Click the worktree. A terminal opens there and runs `claude`. Create a second worktree and start another session; both keep running.
4. When a dot turns to *needs input* (or a notification arrives), jump to it with ⌘J.
5. **⇧⌘D** shows what that session changed. **⌘P** finds a file, **⌘⇧P** finds any worktree.

## How it fits together

```mermaid
flowchart LR
  subgraph App["Fanout (Electron)"]
    R["Renderer<br/>React + xterm.js<br/>no Node access"]
    P["Preload<br/>the only bridge"]
    M["Main process<br/>IPC handlers, git, status, sessions"]
    R <--> P <--> M
  end
  M -- "node-pty" --> C["claude CLI<br/>one per worktree"]
  M -- "execFile, args array" --> G["git"]
  M -. "read only" .-> S["~/.claude/projects<br/>session history"]
  C --> W["Your worktrees"]
  G --> W
```

```mermaid
stateDiagram-v2
  [*] --> Working: output is flowing
  Working --> NeedsInput: bell, or a yes/no prompt appears
  Working --> Idle: output goes quiet
  NeedsInput --> Working: you type
  Idle --> Working: output resumes
  Working --> Exited: claude ends
  Idle --> Exited: claude ends
```

Status comes from output heuristics by default, and becomes exact if you opt in to Claude Code hooks. Module map, IPC contract and status rules: [ARCHITECTURE.md](ARCHITECTURE.md).

## Privacy and trust

| | |
|---|---|
| Network | None by default. One optional update check (off by default): a single `GET` to the GitHub Releases API that reads the latest tag. |
| Telemetry | None. No accounts, no analytics. |
| Your prompts and output | Never logged, stored or sent. Notifications say only `project / worktree`. |
| `~/.claude` | Read only (session titles). Nothing is ever written there. |
| Git | Only through `execFile` with an argument array. Worktree paths are validated on every call. |
| Renderer | Sandboxed, no Node access, strict CSP. |
| Status hooks | Opt-in. You see the exact diff before anything is written, and only to the worktree's local settings file. |

Found a problem? See [SECURITY.md](SECURITY.md). Dependency licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Your data

Settings and project list live in `~/Library/Application Support/Fanout/config.json`. To uninstall, delete `Fanout.app` and, if you want, that folder.

## Compatibility and limits

- macOS only. Apple Silicon is the tested build; Intel is experimental until someone confirms it on real hardware.
- Fanout drives the real `claude` CLI. The session-history reader depends on Claude Code's on-disk format, which is not a public contract, so a future Claude Code update can break it. Everything else keeps working.
- Status detection is a heuristic. A question asked in plain prose, with no prompt or bell, shows as *idle* until you turn on hooks.
- Not built: search across session text.

## Contributing

Pull requests go into `staging`. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [coding standard](CODING_STANDARD.md); commits are signed off (`git commit -s`). Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE) © Hasnain Shabbir

## Trademarks and forks

The code is MIT: fork it, change it, ship it. The name **Fanout** and the logo are not part of that licence. A fork must use its own name and logo and must not suggest it is the official app. Details: [TRADEMARK.md](TRADEMARK.md).
