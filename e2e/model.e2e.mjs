// Model choice: a one-off pick from the worktree menu and the project default both reach `claude --model`; a bad name is refused in main.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, waitTerm } from './harness.mjs'

const sb = makeSandbox('model')
const { app, page, pid } = await launch(sb)
const menu = async (testid) => {
  await page.hover('.wt-row[data-wt="mdl"]')
  await page.click('.wt-row[data-wt="mdl"] [data-testid="wt-more"]')
  await page.click(`[data-testid="${testid}"]`)
}
try {
  await addProjectAndWorktree(page, app, sb, 'mdl')
  await menu('wt-new-haiku')
  await waitTerm(page, /args: .*--model haiku/)
  check('"New session with Haiku" starts claude with --model haiku', true)
  check('the tab title names the model', (await page.locator('.tab.claude .tab-title', { hasText: 'Haiku' }).count()) === 1)

  const ids = await page.evaluate(async () => {
    const { config } = await window.api.getConfig()
    const p = config.projects[0]
    await window.api.setProjectSetup(p.id, { postCreateCommand: null, copyEnv: false, model: 'opus' })
    let refused = ''
    try {
      await window.api.setProjectSetup(p.id, { postCreateCommand: null, copyEnv: false, model: '--dangerously-skip-permissions' })
    } catch (e) {
      refused = String(e.message ?? e)
    }
    return { refused }
  })
  check('a model that looks like a flag is refused', /Model must be/.test(ids.refused), ids.refused)

  const err = await page.evaluate(async () => {
    const { config } = await window.api.getConfig()
    const p = config.projects[0]
    const wts = await window.api.listWorktrees(p.id)
    try {
      await window.api.pty.create({ projectId: p.id, worktreePath: wts[1].path, kind: 'claude', cols: 80, rows: 24, model: 'x; rm -rf ~' })
      return 'allowed'
    } catch (e) {
      return String(e.message ?? e)
    }
  })
  check('pty:create refuses an unsafe one-off model', /Model must be/.test(err), err)

  await page.hover('.wt-row[data-wt="mdl"]')
  await page.click('.wt-row[data-wt="mdl"] [data-testid="wt-new-claude"]')
  await waitTerm(page, /args: .*--model opus/)
  check('the project default model is used for a new session', true)
} catch (e) {
  check('model flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'model')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
