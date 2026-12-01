// M3 carry-over checks (run before M4a work): worktree removal with open tabs, and autoStartClaude=false.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, ptyChildren, seedConfig, sleep, termText, waitTerm } from './harness.mjs'

{
  const sb = makeSandbox('co1')
  const { app, page, pid } = await launch(sb)
  try {
    await addProjectAndWorktree(page, app, sb, 'rm1')
    await waitTerm(page, /FAKE-CLAUDE-READY/)
    await page.click('[data-testid="new-shell"]')
    await page.click('[data-testid="new-claude"]')
    await page.locator('.wt-row[data-wt="rm1"] ~ .sess-toggle, [data-testid="sessions-toggle"][data-wt="rm1"]').first().click()
    await page.click('button:has-text("Continue last")')
    await sleep(1500)
    const tabs = await page.locator('.tab').count()
    const procs = ptyChildren(pid)
    check('open 4 tabs (claude, shell, claude 2, continue) before removal', tabs === 4, `tabs=${tabs}`)
    check('4 pty children alive before removal', procs.length === 4, JSON.stringify(procs))
    await page.hover('.wt-row[data-wt="rm1"]')
    await page.click('.wt-row[data-wt="rm1"] [data-testid="wt-more"]')
    await page.click('[data-testid="wt-remove"]')
    await page.click('.modal button:has-text("Remove")')
    await page.waitForSelector('.wt-row[data-wt="rm1"]', { state: 'detached', timeout: 15000 })
    await sleep(1500)
    check('tabs closed after removal', (await page.locator('.tab').count()) === 0)
    const left = ptyChildren(pid)
    check('no orphan pty processes after removal', left.length === 0, JSON.stringify(left))
  } catch (e) {
    check('carry-over 1 ran without exception', false, String(e))
  } finally {
    await closeApp(app, pid, 'lifecycle')
    sb.cleanup()
  }
}

{
  const sb = makeSandbox('co2')
  seedConfig(sb, { projects: [{ id: 'p1', name: 'repo', repoPath: sb.repo }], settings: { autoStartClaude: false } })
  sb.git('branch', 'feat')
  sb.git('worktree', 'add', '-q', '--', join2(sb.root, 'wts/feat'), 'feat')
  const { app, page, pid } = await launch(sb)
  try {
    await page.waitForSelector('.wt-row[data-wt="feat"]')
    await page.click('.wt-row[data-wt="feat"]')
    await waitTerm(page, /READY>/)
    await sleep(2500)
    const t = await termText(page)
    check('autoStartClaude=false: plain click gives a bare shell', /READY>/.test(t) && !/FAKE-CLAUDE/.test(t), t.slice(-200))
    await page.click('[data-testid="sessions-toggle"][data-wt="feat"]')
    await page.click('button:has-text("New session")')
    await waitTerm(page, /FAKE-CLAUDE-READY args: *(--session-id [0-9a-f-]{36})? *$/m)
    check('New session starts claude with autoStart off', true)
    await page.click('button:has-text("Continue last")')
    await waitTerm(page, /args: --continue/)
    check('Continue last starts claude --continue', true)
  } catch (e) {
    check('carry-over 2 ran without exception', false, String(e))
  } finally {
    await closeApp(app, pid, 'lifecycle')
    sb.cleanup()
  }
}

function join2(a, b) {
  return a + '/' + b
}
process.exit(failed() ? 1 : 0)
