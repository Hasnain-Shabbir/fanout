// End-to-end flows against the built app (out/). Throwaway repo, temp config dir, temp sessions dir, fake claude.
//   1. smoke:    add project > create worktree > terminal shows prompt
//   2. sessions: M3 flow (list, resume, continue, new, session ended + restart)
//   3. settings: dialog, validation, clamping, persistence, live apply, tool check banner
//   4. setup:    post-create command (visible in dialog, runs only for new worktrees), .env copy
//   5. links:    file:line links open `code -g`, escapes rejected
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, newWorktreeButton, projectMenu, check, closeApp, failed, launch, makeSandbox, openShellTab, sleep, typeInTerm, waitTerm } from './harness.mjs'

const enc = (p) => p.replace(/[^A-Za-z0-9]/g, '-')
const ID1 = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'
const cfg = (sb) => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))

async function scenario(name, fn, opts, sandboxOpts) {
  const sb = makeSandbox(name, sandboxOpts)
  const h = await launch(sb, opts)
  try {
    await fn(sb, h)
  } catch (e) {
    check(`${name}: ran without exception`, false, String(e).split('\n').slice(0, 6).join(' | '))
  } finally {
    await closeApp(h.app, h.pid, name)
    sb.cleanup()
  }
}

// ---------- 1. smoke ----------
await scenario('smoke', async (sb, { page, app }) => {
  await addProjectAndWorktree(page, app, sb, 'auth')
  const t = await waitTerm(page, /FAKE-CLAUDE-READY/)
  check('smoke: new worktree opens a terminal running claude in the worktree', /cwd: .*repo-worktrees\/auth/.test(t))
  check('smoke: worktree exists on disk with a new branch', existsSync(join(sb.root, 'repo-worktrees/auth/README.md')) && sb.git('branch', '--list', 'auth').includes('auth'))
  await openShellTab(page)
  check('smoke: shell tab shows a prompt', true)
})

// ---------- 2. sessions (M3) ----------
await scenario('sessions', async (sb, { page, app }) => {
  await addProjectAndWorktree(page, app, sb, 'sess')
  const wt = join(sb.root, 'repo-worktrees/sess')
  const dir = join(sb.sessions, enc(wt))
  mkdirSync(dir, { recursive: true })
  const line = (id, text) => JSON.stringify({ type: 'user', cwd: wt, sessionId: id, message: { role: 'user', content: text } }) + '\n'
  writeFileSync(join(dir, `${ID1}.jsonl`), line(ID1, 'Add the login form'))
  writeFileSync(join(dir, `${ID2}.jsonl`), 'not json at all\n{{{')
  await page.click('[data-testid="sessions-toggle"][data-wt="sess"]')
  await page.waitForSelector(`[data-session="${ID1}"]`)
  const titles = await page.locator('.sess-title').allTextContents()
  check('sessions: lists fixture sessions with title and an unreadable one', titles.includes('Add the login form') && titles.includes('(unreadable session)'), JSON.stringify(titles))
  await page.click(`[data-session="${ID1}"]`)
  await waitTerm(page, new RegExp(`args: --resume ${ID1}`))
  check('sessions: click resumes with claude --resume <id>', true)
  await page.click('button:has-text("Continue last")')
  await waitTerm(page, /args: --continue/)
  check('sessions: Continue last runs claude --continue', true)
  await page.click('button:has-text("New session")')
  await waitTerm(page, /FAKE-CLAUDE-READY args: *(--session-id [0-9a-f-]{36})? *\n/)
  await typeInTerm(page, 'exit\r')
  await page.waitForSelector('[data-testid="session-ended"]', { timeout: 10000 })
  check('sessions: "Session ended" bar shows the exit code', /exit code 3/.test(await page.textContent('[data-testid="session-ended"]')))
  await page.click('[data-testid="session-ended"] button:has-text("Restart")')
  await sleep(1500)
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  check('sessions: Restart starts claude again and the bar goes away', (await page.locator('[data-testid="session-ended"]').count()) === 0)
})

// ---------- 3. settings + first-run checks ----------
await scenario('settings', async (sb, { page, app }) => {
  await addProjectAndWorktree(page, app, sb, 's1')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.keyboard.press('Meta+Comma')
  await page.waitForSelector('[data-testid="settings-dialog"]')
  check('settings: ⌘, opens the dialog', true)
  await page.keyboard.press('Meta+Comma')
  await sleep(300)
  check('settings: ⌘, again closes it', (await page.locator('[data-testid="settings-dialog"]').count()) === 0)
  await page.click('[data-testid="open-settings"]')
  await page.waitForSelector('[data-testid="settings-dialog"]')
  check('settings: gear in the sidebar footer opens it', true)

  // tools check: git/claude/editor found via the login shell (fake claude + fake code come first on PATH)
  await page.waitForSelector('[data-tool="claude"][data-found="true"]')
  const claudeLine = await page.textContent('[data-tool="claude"]')
  check('tools: claude resolved via login shell (fake one first on PATH)', claudeLine.includes(sb.bin), claudeLine)
  check('tools: git and editor found', (await page.locator('[data-found="true"]').count()) === 3)

  // validation: editorCmd and numbers
  await page.fill('[data-testid="set-editorCmd"]', 'code --wait')
  check('validation: bad editor command disables Save and explains', (await page.isDisabled('[data-testid="settings-save"]')) && /letters, digits/.test(await page.textContent('[data-testid="settings-dialog"]')))
  await page.fill('[data-testid="set-editorCmd"]', 'code')
  await page.fill('[data-testid="set-fontSize"]', '999')
  await page.fill('[data-testid="set-scrollback"]', '25000')
  await page.fill('[data-testid="set-gitPollMs"]', '100')
  await page.fill('[data-testid="set-claudeArgs"]', '--model\nopus')
  await page.uncheck('[data-testid="set-notifyEnabled"]')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  check('settings: out-of-range numbers are clamped and shown back (fontSize 999 -> 32, gitPollMs 100 -> 5000)', (await page.inputValue('[data-testid="set-fontSize"]')) === '32' && (await page.inputValue('[data-testid="set-gitPollMs"]')) === '5000')
  const c = cfg(sb)
  check('settings: persisted to config.json, schemaVersion still 1', c.schemaVersion === 1 && c.settings.fontSize === 32 && c.settings.scrollback === 25000 && c.settings.notifyEnabled === false && JSON.stringify(c.settings.claudeArgs) === '["--model","opus"]' && c.settings.gitPollMs === 5000, JSON.stringify(c.settings))
  await page.keyboard.press('Escape')
  await sleep(300)
  const fs = await page.evaluate(() => getComputedStyle(document.querySelector('.term[data-visible="true"] .xterm-rows')).fontSize)
  check('settings: font size applies live to the open terminal', fs === '32px', fs)

  // server-side authority: a direct IPC call with junk is rejected with the real message and nothing is written
  const bad = await page.evaluate(() => window.api.saveSettings({ editorCmd: 'a b', fontSize: 'big' }).then(() => 'saved', (e) => e.message))
  check('settings: main rejects invalid input (not just the UI)', /editorCmd/.test(bad) && /fontSize/.test(bad), bad)
  check('settings: rejected save wrote nothing', cfg(sb).settings.editorCmd === 'code')

  // claudeArgs apply to new terminals
  await page.keyboard.press('Meta+Comma').catch(() => undefined)
  await page.click('[data-testid="new-claude"]')
  await waitTerm(page, /args: --model opus/)
  check('settings: claudeArgs apply to new Claude terminals', true)

  // missing editor -> actionable banner
  await page.evaluate(() => window.api.saveSettings({ editorCmd: 'definitely-not-installed-xyz' }))
  await page.reload()
  await page.waitForSelector('[data-testid="tool-banner"][data-tool="editor"]', { timeout: 20000 })
  const banner = await page.textContent('[data-testid="tool-banner"][data-tool="editor"]')
  check('first-run: missing editor shows a banner naming the command and the fix', /definitely-not-installed-xyz/.test(banner) && /Settings/.test(banner), banner)
  check('first-run: found tools get no banner', (await page.locator('[data-testid="tool-banner"][data-tool="git"], [data-testid="tool-banner"][data-tool="claude"]').count()) === 0)
})

// ---------- 4. post-create + .env copy ----------
await scenario('setup', async (sb, { page, app }) => {
  // an existing worktree (created outside the app) before the app ever sees the project
  sb.git('worktree', 'add', '-q', '-b', 'existing', '--', join(sb.root, 'repo-worktrees/existing'))
  await addProjectAndWorktree(page, app, sb, 'plain')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  check('setup: no post-create command configured -> no setup tab', (await page.locator('.tab:has(.tab-title:text-is("setup"))').count()) === 0)

  await projectMenu(page, 'project-settings')
  await page.fill('[data-testid="postcreate-input"]', 'echo SETUP-OUT-$((20+22)) && pwd > setup-marker.txt')
  await page.check('[data-testid="project-setup"] input[type=checkbox]') // copy .env by default
  await page.click('[data-testid="project-setup"] button:has-text("Save")')
  await page.waitForSelector('[data-testid="project-setup"]', { state: 'detached' })
  const proj = cfg(sb).projects[0]
  check('setup: command and copyEnv saved on the project', proj.postCreateCommand === 'echo SETUP-OUT-$((20+22)) && pwd > setup-marker.txt' && proj.copyEnv === true, JSON.stringify(proj))

  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  const preview = await page.textContent('[data-testid="postcreate-preview"]')
  check('setup: create dialog shows the exact command that will run', preview.includes('echo SETUP-OUT-$((20+22)) && pwd > setup-marker.txt'), preview)
  await page.fill('input[placeholder="auth"]', 'withsetup')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.tab:has(.tab-title:text-is("setup"))', { timeout: 20000 })
  const t = await waitTerm(page, /SETUP-OUT-42/)
  check('setup: runs in a new shell tab with visible output, tab is active', /SETUP-OUT-42/.test(t) && (await page.locator('.tab.active:has(.tab-title:text-is("setup"))').count()) === 1)
  await sleep(500)
  const wt = join(sb.root, 'repo-worktrees/withsetup')
  check('setup: ran inside the new worktree (marker file there)', existsSync(join(wt, 'setup-marker.txt')) && readFileSync(join(wt, 'setup-marker.txt'), 'utf8').trim() === wt)
  check('setup: .env copied from the main checkout (plain copy)', existsSync(join(wt, '.env')) && readFileSync(join(wt, '.env'), 'utf8') === 'SECRET=1\n')

  // opt out per create
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.uncheck('[data-testid="postcreate-run"]')
  await page.uncheck('.modal label:has-text("Copy files from the main checkout") input')
  await page.fill('input[placeholder="auth"]', 'nosetup')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="nosetup"]')
  await sleep(1500)
  check('setup: unticking "Run post-create" -> no setup tab, no marker', (await page.locator('.tab:has(.tab-title:text-is("setup"))').count()) === 1 && !existsSync(join(sb.root, 'repo-worktrees/nosetup/setup-marker.txt')))
  check('setup: unticking "Copy files" -> no .env in that worktree', !existsSync(join(sb.root, 'repo-worktrees/nosetup/.env')))

  // existing worktree: never runs, even if asked directly over IPC
  await page.click('.wt-row[data-wt="existing"]')
  await sleep(1500)
  check('setup: opening an existing worktree does not run it', !existsSync(join(sb.root, 'repo-worktrees/existing/setup-marker.txt')) && (await page.locator('.tab:has(.tab-title:text-is("setup"))').count()) === 1)
  const direct = await page.evaluate(async () => {
    const [p] = (await window.api.getConfig()).config.projects
    return window.api.pty.create({ projectId: p.id, worktreePath: p.repoPath.replace(/repo$/, 'repo-worktrees/existing'), kind: 'shell', cols: 80, rows: 24, postCreate: true }).then(() => 'spawned', (e) => e.message)
  })
  check('setup: main refuses postCreate for a worktree not created in this app', /only run for worktrees created in this app/.test(direct), direct)
  const again = await page.evaluate(async () => {
    const [p] = (await window.api.getConfig()).config.projects
    return window.api.pty.create({ projectId: p.id, worktreePath: p.repoPath.replace(/repo$/, 'repo-worktrees/withsetup'), kind: 'shell', cols: 80, rows: 24, postCreate: true }).then(() => 'spawned', (e) => e.message)
  })
  check('setup: and it is one-shot (a second run for the same new worktree is refused)', /only run for worktrees created in this app/.test(again), again)
})

// ---------- 5. file:line links ----------
await scenario('links', async (sb, { page, app }) => {
  await addProjectAndWorktree(page, app, sb, 'lk')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  writeFileSync(join(sb.root, 'outside.txt'), 'secret')
  const wt = join(sb.root, 'repo-worktrees/lk')
  await openShellTab(page)
  await typeInTerm(page, `printf 'ERR src/app.ts:2:5 and ../../outside.txt and nope/missing.ts:3 end\\n'\r`)
  await waitTerm(page, /\nERR src\/app\.ts:2:5/)

  const center = (needle) =>
    page.evaluate((n) => {
      const rows = [...document.querySelectorAll('.term[data-visible="true"] .xterm-rows > div')].filter((r) => r.textContent.includes(n))
      const row = rows[rows.length - 1] // the printed output, not the typed command
      const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
      for (let node = w.nextNode(); node; node = w.nextNode()) {
        const i = node.textContent.indexOf(n)
        if (i < 0) continue
        const r = document.createRange()
        r.setStart(node, i)
        r.setEnd(node, i + n.length)
        const b = r.getBoundingClientRect()
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      }
      return null
    }, needle)
  const hoverClick = async (needle, shift = false) => {
    const p = await center(needle)
    if (!p) throw new Error(`no text ${needle}`)
    await page.mouse.move(p.x - 30, p.y)
    await page.mouse.move(p.x, p.y, { steps: 4 })
    await sleep(500) // link provider asks main whether the file exists
    if (shift) await page.keyboard.down('Shift')
    await page.mouse.click(p.x, p.y)
    if (shift) await page.keyboard.up('Shift')
    await sleep(800)
  }
  await hoverClick('src/app.ts:2:5')
  await page.waitForSelector('.fv-editor .cm-activeLine', { timeout: 10000 })
  check('links: a click opens the file in the Files tab beside the terminal, at the line', (await page.textContent('.fv-editor .cm-activeLine')).includes('export const b = 2') && (await page.locator('.term[data-visible="true"]').count()) >= 1)
  await page.click('.term[data-visible="true"]')
  await hoverClick('src/app.ts:2:5', true)
  const readLog = () => (existsSync(sb.codeLog) ? readFileSync(sb.codeLog, 'utf8') : '')
  for (let i = 0; i < 20 && !readLog().includes(':2:5'); i++) await sleep(300) // the editor is resolved through a login shell: slow under load
  const log = readLog()
  check('links: ⇧-click runs `code -g <realpath>:2:5` (fake code)', log.trim().split('\n').pop() === `-g ${wt}/src/app.ts:2:5`, JSON.stringify(log))
  const before = log
  await hoverClick('../../outside.txt', true)
  await hoverClick('nope/missing.ts:3', true)
  const after = existsSync(sb.codeLog) ? readFileSync(sb.codeLog, 'utf8') : ''
  check('links: a path escaping the worktree or a missing file is not clickable', after === before, after)
  const esc = await page.evaluate(async () => {
    const [p] = (await window.api.getConfig()).config.projects
    const path = p.repoPath.replace(/repo$/, 'repo-worktrees/lk')
    const r = {}
    for (const ref of [{ path: '../../outside.txt' }, { path: '/etc/passwd' }, { path: 'src/../../../outside.txt', line: 1 }]) r[ref.path] = await window.api.openLink(p.id, path, ref).then(() => 'opened', (e) => e.message)
    r.badWorktree = await window.api.openLink(p.id, p.repoPath + '/..', { path: 'x' }).then(() => 'opened', (e) => e.message)
    return r
  })
  check('links: main rejects escapes and unknown worktrees even when called directly', Object.values(esc).every((m) => /not inside this worktree|Not a worktree/.test(m)), JSON.stringify(esc))
})

// ---------- 6. first-run: claude and editor missing ----------
await scenario(
  'missing',
  async (sb, { page }) => {
    await page.waitForSelector('[data-testid="tool-banner"][data-tool="claude"]', { timeout: 20000 })
    const claude = await page.textContent('[data-testid="tool-banner"][data-tool="claude"]')
    check('first-run: missing claude -> banner says how to fix it', /Claude Code not found/.test(claude) && /Install Claude Code/.test(claude) && /log in/.test(claude), claude)
    check('first-run: missing editor (code) -> banner too', (await page.locator('[data-testid="tool-banner"][data-tool="editor"]').count()) === 1)
    check('first-run: git found (/usr/bin/git) -> no git banner', (await page.locator('[data-testid="tool-banner"][data-tool="git"]').count()) === 0)
    await page.click('[data-testid="tool-banner"][data-tool="claude"] button[title="Dismiss"]')
    check('first-run: banner can be dismissed', (await page.locator('[data-testid="tool-banner"][data-tool="claude"]').count()) === 0)
    await page.click('[data-testid="tool-banner"][data-tool="editor"] button:has-text("Settings")')
    await page.waitForSelector('[data-tool="editor"][data-found="false"]')
    check('first-run: Settings lists the same missing tools with advice', /Shell Command/.test(await page.textContent('[data-tool="editor"]')))
  },
  undefined,
  { minimalPath: true }
)

process.exit(failed() ? 1 : 0)
