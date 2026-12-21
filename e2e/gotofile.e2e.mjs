// Go to file (⌘P): fuzzy-find a file of the focused worktree and open it in its Files tab at `name:line`; ⌘⇧P still switches worktree.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('gotofile')
const { app, page, pid } = await launch(sb)
try {
  await addProjectAndWorktree(page, app, sb, 'gf')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.keyboard.press('Meta+P')
  await page.waitForSelector('[data-testid="goto-file"]')
  check('⌘P opens Go to file', true)
  await page.fill('[data-testid="goto-input"]', 'app:2')
  await page.waitForSelector('[data-testid="goto-row"][data-path="src/app.ts"]')
  check('a fuzzy name finds the file, the line suffix is ignored for matching', (await page.getAttribute('[data-testid="goto-row"]', 'data-path')) === 'src/app.ts')
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="goto-file"]', { state: 'detached' })
  await page.waitForSelector('.fv-editor .cm-activeLine', { timeout: 10000 })
  check('Enter opens it in the Files tab at that line', (await page.textContent('.fv-editor .cm-activeLine')).includes('export const b = 2'))
  check('in the same pane (no split)', (await page.locator('.pane-head').count()) === 1, String(await page.locator('.pane-head').count()))

  await page.keyboard.press('Meta+Shift+P')
  await sleep(300)
  check('⌘⇧P opens the worktree switcher', (await page.locator('[data-testid="switcher"]').count()) === 1)
  await page.keyboard.press('Escape')
} catch (e) {
  check('gotofile flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'gotofile')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
