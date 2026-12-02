#!/usr/bin/env node
// Launches the app in a sandbox so real config, real ~/.claude and real repos are never touched.
//   node testing/sandbox.mjs [--playground <dir>] [--app "<path to .app>"] [--real] [--reset]
//
// Default mode is FAKE claude: a scripted stand-in on PATH (type `help` in a Claude tab) so status, notifications, markdown
// colouring and links can be triggered on demand without spending tokens. --real keeps your real `claude` (still a sandboxed
// config + sessions folder, so the app's own state is throwaway).
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const opt = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined)
const playground = resolve(opt('--playground') ?? join(homedir(), 'wt-playground'))
const real = argv.includes('--real')
const sandbox = join(playground, '_sandbox')

if (!existsSync(join(playground, 'acme-api'))) {
  console.error(`No playground at ${playground}. Run: node testing/setup-playground.mjs ${playground}`)
  process.exit(1)
}
if (argv.includes('--reset')) rmSync(sandbox, { recursive: true, force: true })

const candidates = [opt('--app'), join(ROOT, 'dist/mac-arm64/WT Code.app'), '/Applications/WT Code.app'].filter(Boolean)
const appPath = candidates.find((p) => existsSync(p))
if (!appPath) {
  console.error('No built app found. Run `npm run package` first (or pass --app "<path>.app").')
  process.exit(1)
}

const data = join(sandbox, 'data')
const sessions = join(sandbox, 'claude-projects')
const bin = join(sandbox, 'bin')
const zdot = join(sandbox, 'zdot')
for (const d of [data, sessions, bin, zdot]) mkdirSync(d, { recursive: true })

// ---- fake claude (only used when not --real) -------------------------------------------------------------------------
writeFileSync(
  join(bin, 'claude'),
  `#!/bin/sh
# Fake claude for the wt-claude playground. Type "help" for the commands.
if [ "$1" = "-p" ]; then cat "${join(sandbox, 'ctx-report.md')}"; exit 0; fi
echo "FAKE CLAUDE (playground)  args: $*"
echo "cwd: $(pwd)"
echo 'type "help" for what I can do'
while IFS= read -r line; do
  case "$line" in
    help) echo "work   busy for 12s, then idle (status Working -> Idle, 'finished' notification)"
          echo "ask    permission prompt (status Needs input)"
          echo "bell   terminal bell (Needs input)"
          echo "md     markdown inside a code fence (markdown styling + copy button)"
          echo "diff   a diff code block (red/green)"
          echo "link   file:line links (clickable)"
          echo "long   very long lines (reading width)"
          echo "exit   exit with code 3 (Session ended bar)"
          echo "anything else is echoed";;
    work) i=0; while [ $i -lt 12 ]; do printf '\\r✻ Working… %ss (esc to interrupt)' $i; sleep 1; i=$((i+1)); done; printf '\\n'; echo "Done: pretend work finished.";;
    ask) printf 'Do you want to proceed?\\n ❯ 1. Yes\\n   2. No, tell Claude what to do differently\\n Esc to cancel\\n';;
    bell) printf 'I need you\\a\\n';;
    md) printf '%s\\n' '\`\`\`markdown' '## Summary' '' '**Before:** login was open to everyone.' '**After:** login needs a password, see \`src/server.js\`.' '' '- first point' '- second point' '1. step one' '2. step two' '\`\`\`';;
    diff) printf '%s\\n' '\`\`\`diff' '--- a/src/tasks.js' '+++ b/src/tasks.js' '@@ -1,3 +1,4 @@' ' const tasks = []' '-export const listTasks = () => tasks' '+export const listTasks = () => tasks.slice()' '+export const findTask = (id) => tasks.find((t) => t.id === id)' '\`\`\`';;
    link) echo "Edited src/tasks.js:3:5 and src/server.js:7 and README.md (also ../outside.txt:1 which must NOT link)";;
    long) i=0; while [ $i -lt 4 ]; do echo "This is a deliberately very long line of prose that keeps going and going so that you can see what the reading width setting does to wrapping at wide window sizes, because a line this long is hard to read. Line $i."; i=$((i+1)); done;;
    exit) echo bye; exit 3;;
    *) echo "echo: $line";;
  esac
done
`,
  { mode: 0o755 }
)
chmodSync(join(bin, 'claude'), 0o755)
copyFileSync(join(ROOT, 'src/shared/__fixtures__/context-report.md'), join(sandbox, 'ctx-report.md'))
writeFileSync(join(zdot, '.zshrc'), `export PATH="${real ? '' : bin + ':'}$PATH"\nPS1='%~ $ '\n`)

// ---- fake past sessions for busy-feature (sessions list, titles, unreadable, empty) -----------------------------------
const encode = (p) => p.replace(/[^A-Za-z0-9]/g, '-')
const sessionDir = (wt) => {
  const d = join(sessions, encode(realpathSync(wt)))
  mkdirSync(d, { recursive: true })
  return d
}
const line = (cwd, role, text) => JSON.stringify({ type: role, cwd, message: { role, content: role === 'user' ? text : [{ type: 'text', text }] } })
const writeSession = (wt, id, lines, mtimeOffsetMin) => {
  const f = join(sessionDir(wt), `${id}.jsonl`)
  writeFileSync(f, lines.join('\n') + '\n')
  const t = new Date(Date.now() - mtimeOffsetMin * 60_000)
  utimesSync(f, t, t)
}
const busy = realpathSync(join(playground, 'acme-api-worktrees', 'busy-feature'))
writeSession(busy, '11111111-1111-4111-8111-111111111111', [line(busy, 'user', 'Add a findTask helper and use it in the GET /tasks/:id route'), line(busy, 'assistant', 'Done. I added findTask.'), line(busy, 'user', 'Now add a test for it'), line(busy, 'assistant', 'Test added.')], 30)
writeSession(busy, '22222222-2222-4222-8222-222222222222', [line(busy, 'user', 'x'.repeat(40) + ' this is a very long first prompt that must be cut at eighty characters in the sessions list so rows stay one line ' + 'y'.repeat(40)), line(busy, 'assistant', 'ok')], 60 * 26)
writeSession(busy, '33333333-3333-4333-8333-333333333333', ['{ this is not json', 'neither is this'], 60 * 50)
writeSession(busy, '44444444-4444-4444-8444-444444444444', [JSON.stringify({ type: 'summary', summary: 'no typed prompt here' })], 60 * 72)
writeFileSync(join(sessionDir(busy), '55555555-5555-4555-8555-555555555555.jsonl'), '') // empty: must be hidden

const env = {
  ...process.env,
  WT_CLAUDE_DATA_DIR: data,
  WT_CLAUDE_SESSIONS_DIR: sessions,
  ...(real ? {} : { ZDOTDIR: zdot })
}
const exe = join(appPath, 'Contents', 'MacOS', 'WT Code')
console.log(`Sandbox:     ${sandbox}
App:         ${appPath}
Claude:      ${real ? 'REAL (your claude, sandboxed config)' : 'FAKE (type "help" in a Claude tab)'}
Config dir:  ${data}
Sessions:    ${sessions}   (the app reads this instead of ~/.claude/projects)
Reset state: node testing/sandbox.mjs --reset
`)
if (!process.env.WT_SANDBOX_DRYRUN) spawn(exe, [], { env, detached: true, stdio: "ignore" }).unref()
