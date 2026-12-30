// Workspaces: save the screen (tabs, split, theme), close everything, open it again. Claude tabs resume their conversation.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, newWorktreeButton, sleep, termText, waitTerm } from './harness.mjs'

const sb = makeSandbox('workspaces')
const { app, page, pid } = await launch(sb)
const cfg = () => page.evaluate(async () => (await window.api.getConfig()).config)
const bodyBg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
const tabCount = () => page.locator('.tab').count()
const paneCount = () => page.locator('[data-testid="pane-head"]').count()
try {
  page.on('dialog', (d) => void d.accept())
  await addProjectAndWorktree(page, app, sb, 'ws-a')
  await waitTerm(page, /FAKE-CLAUDE-READY args:.*--session-id [0-9a-f-]{36}/)
  const a = await termText(page)
  const sidA = /--session-id ([0-9a-f-]{36})/.exec(a)?.[1]
  check('a new Claude session starts under an id we know (--session-id)', !!sidA, a.slice(-200))

  // Claude's own session file for that id (fixture in the temp sessions dir, never ~/.claude).
  const wtA = join(sb.root, 'repo-worktrees/ws-a')
  const dir = join(sb.sessions, wtA.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${sidA}.jsonl`), JSON.stringify({ type: 'user', cwd: wtA, message: { role: 'user', content: 'build the login page' } }) + '\n')

  await page.click('[data-testid="new-shell"]')
  await page.locator('[data-testid="split-right"]').first().click()
  await newWorktreeButton(page, 0)
  await page.waitForSelector('[data-testid="branch-base"] .bsel-val:not(.ph)')
  await page.fill('input[placeholder="auth"]', 'ws-b')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="ws-b"]')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('[data-testid="open-diff"]')
  await sleep(800)
  const before = { tabs: await tabCount(), panes: await paneCount() }
  check('the screen is split in 2 panes with several tabs before saving', before.panes === 2 && before.tabs >= 4, JSON.stringify(before))

  await page.click('[data-testid="open-workspaces"]')
  await page.waitForSelector('[data-testid="workspaces-dialog"]')
  check('Save is disabled without a name', await page.isDisabled('[data-testid="ws-save"]'))
  await page.fill('[data-testid="ws-name"]', 'Login feature')
  await page.click('[data-testid="ws-save"]')
  await page.waitForSelector('[data-testid="ws-row"][data-name="Login feature"]')
  const saved = (await cfg()).workspaces[0]
  check('it is saved in config with every tab', saved.tabs.length === before.tabs && Object.keys(saved.panes).length === 2, JSON.stringify(saved.tabs.map((t) => t.kind)))
  const claudeA = saved.tabs.find((t) => t.kind === 'claude' && t.worktreePath.endsWith('ws-a'))
  const claudeB = saved.tabs.find((t) => t.kind === 'claude' && t.worktreePath.endsWith('ws-b'))
  check('a Claude tab with a real session file keeps its id', claudeA?.sessionId === sidA, String(claudeA?.sessionId))
  check('a Claude tab without a session file saves no id (it will start fresh)', claudeB && claudeB.sessionId === undefined)
  check('the workspace holds no terminal text or commands', !JSON.stringify(saved).includes('FAKE-CLAUDE') && !/exec|rm -rf/.test(JSON.stringify(saved)))

  // Change the look, then open the workspace: it restores its theme.
  await page.click('[data-testid="workspaces-dialog"] button:has-text("Close")')
  await page.click('[data-testid="open-settings"]')
  await page.selectOption('[data-testid="set-appTheme"]', 'monokai')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await sleep(400)
  check('the theme was changed after saving', (await bodyBg()) === 'rgb(39, 40, 34)', await bodyBg())

  await page.click('[data-testid="open-workspaces"]')
  await page.click('[data-testid="ws-row"][data-name="Login feature"] [data-testid="ws-open"]')
  await page.waitForSelector('[data-testid="workspaces-dialog"]', { state: 'detached', timeout: 30000 })
  await sleep(1500)
  const after = { tabs: await tabCount(), panes: await paneCount() }
  check('opening restores the same panes and tabs', after.panes === before.panes && after.tabs === before.tabs, JSON.stringify([before, after]))
  check('opening restores the saved theme', (await bodyBg()) === 'rgb(16, 21, 20)', await bodyBg())

  // The restored Claude tab of ws-a resumed the saved conversation.
  await page.locator('.tab', { hasText: 'claude' }).first().click()
  await waitTerm(page, new RegExp(`FAKE-CLAUDE-READY args:.*--resume ${sidA.slice(0, 8)}`), 15000)
  check('the Claude tab resumed its conversation (--resume <id>)', true)
  const cfgAfter = await cfg()
  check('workspaces survive in config', cfgAfter.workspaces.length === 1)

  // Delete.
  await page.click('[data-testid="open-workspaces"]')
  await page.click('[data-testid="ws-delete"]')
  await page.waitForSelector('[data-testid="ws-empty"]')
  check('deleting removes it from config', (await cfg()).workspaces.length === 0)

  // main refuses a hand-made payload.
  const refused = await page.evaluate(async () => {
    try {
      await window.api.saveWorkspace({ name: 'x', tabs: [{ kind: 'claude', projectId: 'nope', worktreePath: '/x', title: 't' }], tree: { t: 'leaf', id: 'p1' }, panes: { p1: { tabs: [0] } }, focus: 'p1', collapsed: {} })
      return 'saved'
    } catch (e) {
      return String(e.message ?? e)
    }
  })
  check('main refuses a workspace for an unknown project', /unknown project/.test(refused), refused)
} catch (e) {
  check('workspaces flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'workspaces')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
