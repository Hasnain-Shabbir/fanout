// Two-finger horizontal swipe moves focus between split panes; vertical scrolling does not.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('swipe')
const { app, page, pid } = await launch(sb)
const focusedPane = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="pane-head"]')].findIndex((e) => e.classList.contains('cur')))
const wheel = async (dx, dy, n = 6) => {
  const box = await page.locator('.term[data-visible="true"]').first().boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < n; i++) {
    await page.mouse.wheel(dx, dy)
    await sleep(16)
  }
}
try {
  await addProjectAndWorktree(page, app, sb, 'swipe-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.locator('[data-testid="split-right"]').first().click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)
  await sleep(800)
  check('after splitting the new (right) pane is focused', (await focusedPane()) === 1, String(await focusedPane()))
  await wheel(-40, 0)
  await sleep(300)
  check('swipe left moves focus to the left pane', (await focusedPane()) === 0, String(await focusedPane()))
  await sleep(500)
  await wheel(40, 0)
  await sleep(300)
  check('swipe right moves focus back to the right pane', (await focusedPane()) === 1, String(await focusedPane()))
  await sleep(500)
  await wheel(0, 80)
  await sleep(300)
  check('vertical scrolling does not change the pane', (await focusedPane()) === 1)
  await sleep(500)
  await wheel(40, 0)
  await sleep(300)
  check('swiping past the edge does nothing', (await focusedPane()) === 1)
} catch (e) {
  check('swipe flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'swipe')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
