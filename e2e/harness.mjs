// Shared e2e helpers. Everything runs against throwaway dirs: a temp git repo, a temp
// FANOUT_DATA_DIR (config), a temp FANOUT_SESSIONS_DIR (never ~/.claude), a fake `claude`
// and a temp ZDOTDIR so the user's real zsh startup files are not used.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

export const ROOT = resolve(new URL('..', import.meta.url).pathname)
export const APP_BIN = process.env.WT_APP_BIN || join(ROOT, 'dist/mac-arm64/Fanout.app/Contents/MacOS/Fanout')

let failures = 0
export const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${detail}`}`)
  if (!ok) failures++
}
export const failed = () => failures
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Node helper used by the fake claude: runs the project's hook commands the way Claude Code does.
// Mimics the layout of Claude Code's prompt (verified against the real CLI): two ────── rules, "❯ " + text between them, and the
// terminal cursor parked on the insertion point. Supports typing, Left/Right and Backspace; Enter prints PROMPT-RESULT:<text>.
const FAKE_PROMPT = `
const rule = '─'.repeat(60)
let text = []
let pos = 0
const draw = () => process.stdout.write('\\x1b[2K\\r❯ ' + text.join('') + '\\x1b[' + (3 + pos) + 'G')
process.stdin.setRawMode(true)
process.stdout.write(rule + '\\n❯ \\n' + rule + '\\x1b[1A')
draw()
process.stdin.on('data', (d) => {
  const s = d.toString()
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith('\\x1b[D', i)) { pos = Math.max(0, pos - 1); i += 2 }
    else if (s.startsWith('\\x1b[C', i)) { pos = Math.min(text.length, pos + 1); i += 2 }
    else if (s[i] === '\\x7f') { if (pos > 0) { text.splice(pos - 1, 1); pos-- } }
    else if (s[i] === '\\r') { process.stdout.write('\\x1b[1B\\nPROMPT-RESULT:' + text.join('') + '|\\n'); process.exit(0) }
    else if (s[i] >= ' ') { text.splice(pos, 0, s[i]); pos++ }
  }
  draw()
})
`
const FAKE_HOOK_RUNNER = `
const { spawnSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const [event, ntype] = (process.argv[2] || '').split(':')
const cwd = process.cwd()
let handlers = []
try {
  const cfg = JSON.parse(readFileSync(cwd + '/.claude/settings.local.json', 'utf8'))
  for (const g of cfg.hooks?.[event] ?? []) {
    const m = g.matcher
    if (m && m !== '*' && event === 'Notification' && m !== ntype) continue
    for (const h of g.hooks ?? []) if (h.type === 'command') handlers.push(h)
  }
} catch {}
const input = { session_id: 'fake-session-1', transcript_path: '/fake/SECRET-transcript.jsonl', cwd, hook_event_name: event }
if (event === 'UserPromptSubmit') input.prompt = 'SECRET-PROMPT-TEXT please fix the bug'
if (event === 'Notification') Object.assign(input, { message: 'SECRET-MESSAGE needs permission', notification_type: ntype || 'permission_prompt' })
if (event === 'Stop') input.last_assistant_message = 'SECRET-ANSWER done'
for (const h of handlers) spawnSync('/bin/sh', ['-c', h.command], { input: JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: cwd }, timeout: 10000 })
console.log('hook-ran:' + event + ':' + handlers.length)
`

const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'pipe' }).toString()

export function makeSandbox(label = 'e2e', { minimalPath = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `wt-${label}-`)))
  const repo = join(root, 'repo')
  mkdirSync(repo)
  const g = (...a) => sh('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], repo)
  g('init', '-q', '-b', 'main')
  writeFileSync(join(repo, 'README.md'), 'hello\n')
  mkdirSync(join(repo, 'src'))
  writeFileSync(join(repo, 'src/app.ts'), 'export const a = 1\nexport const b = 2\n')
  writeFileSync(join(repo, '.gitignore'), '.env\n')
  writeFileSync(join(repo, '.env'), 'SECRET=1\n')
  g('add', '-A')
  g('commit', '-q', '-m', 'init')
  const bin = join(root, 'bin')
  mkdirSync(bin)
  // Fake claude: prints its args, echoes lines, exits with code 3 on "exit". Extra commands used by the M4b flows:
  //   hook:<Event>[:<notification_type>]  behaves like Claude Code: reads <cwd>/.claude/settings.local.json and runs
  //                                       every matching hook command with JSON on stdin (prints "hook-ran:<Event>:<n>")
  //   bell   prints BEL (a terminal bell)      size   prints the pty size (`stty size`), to check resize   cat:<file> prints a file
  writeFileSync(join(bin, 'fake-claude-hooks.cjs'), FAKE_HOOK_RUNNER)
  // A turn that prints until it is interrupted with Esc.
  writeFileSync(join(bin, 'fake-busy.cjs'), `process.stdin.setRawMode(true)
const tick = setInterval(() => process.stdout.write('thinking '), 150)
process.stdin.on('data', (d) => {
  if (!d.includes(27)) return
  clearInterval(tick)
  process.stdout.write('\\r\\nINTERRUPTED\\r\\n')
  process.stdin.setRawMode(false)
  process.exit(0)
})
`)
  writeFileSync(join(bin, 'fake-prompt.cjs'), FAKE_PROMPT)
  writeFileSync(
    join(bin, 'claude'),
    `#!/bin/sh\ncase "$*" in *--json-schema*) cat >> "${join(root, 'flow-prompt.log')}"; cat "${join(root, 'flows.json')}"; exit 0;; *--input-format*) exec "${process.execPath}" "${join(ROOT, 'e2e/fake-chat.cjs')}" "$@";; esac\nif [ "$1" = "-p" ]; then echo "$@" >> "${join(root, 'claude-p-args.log')}"; cat "${join(root, 'ctx-report.md')}"; exit 0; fi\necho "FAKE-CLAUDE-READY args: $*"\necho "cwd: $(pwd)"\necho "account-dir: \${CLAUDE_CONFIG_DIR##*/}."\nwhile IFS= read -r line; do\n  case "$line" in exit) echo bye; exit 3;; bell) printf 'BELL\\a\\n';; size) echo "SIZE $(stty size)";; prompt) "${process.execPath}" "${join(bin, 'fake-prompt.cjs')}";; busy) "${process.execPath}" "${join(bin, 'fake-busy.cjs')}";; hook:*) "${process.execPath}" "${join(bin, 'fake-claude-hooks.cjs')}" "\${line#hook:}";; cat:*) cat "\${line#cat:}";; *) echo "echo: $line";; esac\ndone\n`
  )
  chmodSync(join(bin, 'claude'), 0o755)
  // What `claude -p "/context"` prints (a real report, paths made neutral); the fake answers it and logs its arguments.
  copyFileSync(join(ROOT, 'src/shared/__fixtures__/context-report.md'), join(root, 'ctx-report.md'))
  // Fake `code`: records its args so the file:line link test can assert them.
  const codeLog = join(root, 'code-args.log')
  writeFileSync(join(bin, 'code'), `#!/bin/sh\necho "$@" >> "${codeLog}"\n`)
  chmodSync(join(bin, 'code'), 0o755)
  const zdot = join(root, 'zdot')
  mkdirSync(zdot)
  // minimalPath: a login shell where neither the fake claude/code nor the real ones are on PATH (only git in /usr/bin).
  writeFileSync(join(zdot, '.zshrc'), minimalPath ? `export PATH=/usr/bin:/bin:/usr/sbin:/sbin\nPS1='READY> '\n` : `export PATH="${bin}:$PATH"\nPS1='READY> '\n`)
  const data = join(root, 'data')
  const sessions = join(root, 'sessions')
  mkdirSync(data)
  mkdirSync(sessions)
  return { root, repo, bin, zdot, data, sessions, codeLog, git: g, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

export function seedConfig(sb, patch = {}) {
  const cfg = { schemaVersion: 1, projects: [], ui: { collapsed: {}, sidebarHidden: false }, settings: {}, ...patch }
  writeFileSync(join(sb.data, 'config.json'), JSON.stringify(cfg, null, 2))
}

export async function launch(sb, { packaged = !!process.env.FANOUT_E2E_PACKAGED, extraEnv = {} } = {}) {
  // Flows that did not seed a config run on the plain terminal baseline (no width cap, 100% line height),
  // so they test their own feature and not the readable defaults; flows that seed their own config see the real defaults.
  if (!existsSync(join(sb.data, 'config.json'))) seedConfig(sb, { settings: { fontSize: 13, lineHeightPct: 100, readingWidthCols: 0, minimumContrastRatio: 1 } })
  const env = {
    ...process.env,
    SHELL: '/bin/zsh',
    ZDOTDIR: sb.zdot,
    FANOUT_DATA_DIR: sb.data,
    FANOUT_SESSIONS_DIR: sb.sessions,
    // Never the real speech helper: tests must not open the microphone.
    FANOUT_SPEECH_BIN: join(sb.root, 'fake-speech'),
    // Background by default: the app window is never shown or focused. FANOUT_E2E_VISIBLE=1 shows it (to watch a run).
    FANOUT_E2E_BG: process.env.FANOUT_E2E_VISIBLE ? '' : '1',
    ...extraEnv
  }
  const app = await electron.launch(packaged ? { executablePath: APP_BIN, env } : { args: [join(ROOT, 'out/main/index.js')], env })
  const page = await app.firstWindow()
  await page.waitForSelector('.sidebar', { timeout: 20000 })
  return { app, page, pid: app.process().pid }
}

/** Stub the native folder picker so "Add project" can be driven. */
export async function stubFolderPicker(app, path) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, path)
}

export async function termText(page) {
  return page.evaluate(() => (document.querySelector('.term[data-focused="true"]') ?? document.querySelector('.term[data-visible="true"]'))?.querySelector('.xterm-rows')?.innerText ?? '')
}
export async function waitTerm(page, re, timeout = 15000) {
  const end = Date.now() + timeout
  let t = ''
  while (Date.now() < end) {
    t = await termText(page)
    if (re.test(t)) return t
    await sleep(200)
  }
  throw new Error(`terminal never matched ${re}; last text: ${JSON.stringify(t.slice(-300))}`)
}
export async function typeInTerm(page, text) {
  await page.locator('.term[data-focused="true"] textarea').focus()
  await page.keyboard.type(text)
}

/** pty children of the app process (shells + fake claude), excluding Electron helpers and the app's own short-lived git/lsof polling and `sh -c` helpers (real pty shells run as `-l -i`). */
export function ptyChildren(pid) {
  let out = ''
  try {
    out = sh('ps', ['-axo', 'pid=,ppid=,command='], '/')
  } catch {
    return []
  }
  return out
    .split('\n')
    .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l))
    .filter((m) => m && Number(m[2]) === pid && !/^\(.*\)$|Helper|crashpad/i.test(m[3]) && !/^(\/\S*\/)?(git|lsof|afplay)\s/.test(m[3] + ' ') && !/\s-c\s/.test(m[3]) && !m[3].includes('--no-session-persistence'))
    .map((m) => ({ pid: Number(m[1]), cmd: m[3] }))
}

/** The project row's "+" only appears on hover (it overlays the row), so hover first like a user. */
export async function newWorktreeButton(page, projectIndex = 0) {
  const row = page.locator('.project-row').nth(projectIndex)
  await row.hover()
  await row.locator('button[title="New worktree"]').click({ force: true })
}

/** Open the project's ⋯ menu (hover first, the button overlays the row) and click one of its items. */
export async function projectMenu(page, testid, projectIndex = 0) {
  const row = page.locator('.project-row').nth(projectIndex)
  await row.hover()
  await row.locator('[data-testid="project-more"]').click({ force: true })
  await page.click(`[data-testid="${testid}"]`)
}

export async function addProjectAndWorktree(page, app, sb, name) {
  await stubFolderPicker(app, sb.repo)
  await page.click('[data-testid="add-project"]')
  await page.waitForSelector('.project-name')
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', name)
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector(`.wt-row[data-wt="${name}"]`)
}

/** Poll until the pty child count equals `expected` (the app's own short-lived git/lsof helpers come and go); returns the last count. */
export async function settledPtyCount(pid, expected, ms = 5000) {
  const end = Date.now() + ms
  let n = ptyChildren(pid).length
  while (n !== expected && Date.now() < end) {
    await sleep(200)
    n = ptyChildren(pid).length
  }
  return n
}

/**
 * Quit the app, but never hang the test run: node-pty's spawn-helper has been seen (rarely, mostly
 * right after a rebuild) blocked in open() on a pty slave, which makes Electron's quit wait forever.
 * After 10s we report it, SIGKILL the app and its leftover pty children, and count it as a failure.
 */
export async function closeApp(app, pid, label = 'app') {
  const r = await Promise.race([app.close().then(() => 'closed', () => 'closed'), sleep(10000).then(() => 'hung')])
  if (r === 'hung') {
    const kids = (() => {
      try {
        return sh('ps', ['-axo', 'pid=,ppid='], '/').split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter(([, pp]) => pp === pid).map(([p]) => p)
      } catch {
        return []
      }
    })()
    for (const p of [...kids, pid]) {
      try {
        process.kill(p, 'SIGKILL')
      } catch {
        /* already gone */
      }
    }
    check(`${label}: app quits within 10s`, false, 'quit hung (known intermittent node-pty spawn-helper issue); killed')
  }
}

/** Click "＋ shell" and wait until the NEW shell tab is the active one and shows its prompt (the claude tab's scrollback also contains the prompt text, so wait on the tab first). */
export async function openShellTab(page) {
  const before = await page.locator('.tab.shell').count()
  await page.locator('[data-testid="new-shell"]').first().click()
  await page.waitForFunction((n) => document.querySelectorAll('.tab.shell').length > n && document.querySelector('.tab.shell.active'), before)
  await waitTerm(page, /READY>\s*$/)
  await sleep(400) // let zsh finish init so type-ahead isn't dropped
}

/** A second throwaway repo (e.g. the "backend") next to the sandbox repo. */
export function makeExtraRepo(sb, name) {
  const dir = join(sb.root, name)
  mkdirSync(dir)
  const g = (...a) => sh('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], dir)
  g('init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'README.md'), name + '\n')
  g('add', '-A')
  g('commit', '-q', '-m', 'init')
  return dir
}

/** Add another project through the (stubbed) folder picker and create a worktree in the project at `index` (0-based). */
export async function addProjectWithWorktree(page, app, repoPath, projectIndex, wtName) {
  await stubFolderPicker(app, repoPath)
  await page.click('[data-testid="add-project"]')
  await page.waitForFunction((n) => document.querySelectorAll('.project-name').length >= n, projectIndex + 1)
  await newWorktreeButton(page, projectIndex)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', wtName)
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector(`.wt-row[data-wt="${wtName}"]`)
}
