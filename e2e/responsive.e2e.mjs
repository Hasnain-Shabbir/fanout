// Narrow windows (half-screen, side by side): no horizontal overflow, readable tabs, secondary pane actions in a ⋯ menu.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('responsive')
const { app, page, pid } = await launch(sb)
const resize = async (w, h) => {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h])
  await sleep(600)
}
const overflowX = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
try {
  const minW = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMinimumSize()[0])
  check('the window can be as narrow as a half screen on a 13-inch MacBook (<= 720)', minW <= 720, String(minW))

  await addProjectAndWorktree(page, app, sb, 'resp-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.locator('[data-testid="split-right"]').first().click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)

  await resize(1400, 900)
  check('wide: full action icons, no ⋯ menu', (await page.locator('[data-testid="pane-more"]').count()) === 0 && (await page.locator('[data-testid="open-diff"]').count()) >= 2)

  await resize(720, 800)
  check('720px: no horizontal overflow', (await overflowX()) <= 0, String(await overflowX()))
  check('720px: every pane has a ⋯ menu instead of the secondary icons', (await page.locator('[data-testid="pane-more"]').count()) === 2 && (await page.locator('[data-testid="open-diff"]').count()) === 0)
  const tabW = await page.locator('.tab').first().evaluate((e) => e.getBoundingClientRect().width)
  check('720px: the tab is wide enough to read', tabW >= 80, String(Math.round(tabW)))
  const closeVisible = await page.locator('[data-testid="pane-close"]').last().evaluate((e) => e.getBoundingClientRect().right <= innerWidth)
  check('720px: the last pane’s close button is inside the window', closeVisible)
  const sbH = await page.locator('.statusbar').evaluate((e) => e.getBoundingClientRect().height)
  check('720px: the status bar stays one line', sbH <= 30, String(sbH))

  await page.locator('[data-testid="pane-more"]').first().click()
  await page.waitForSelector('[data-testid="pm-shell"]')
  check('the ⋯ menu offers chat, shell, changes, review, reply, files and splits', (await page.locator('[data-testid^="pm-"]').count()) === 8)
  await page.click('[data-testid="pm-shell"]')
  await page.waitForFunction(() => document.querySelectorAll('.tab.shell').length === 1)
  check('a menu action works (New shell)', true)

  await resize(640, 600)
  check('640px: no horizontal overflow', (await overflowX()) <= 0, String(await overflowX()))
  const sidebarW = await page.locator('.sidebar').evaluate((e) => e.getBoundingClientRect().width)
  check('640px: the sidebar yields room (<= 36% of the window)', sidebarW <= 640 * 0.36 + 1, String(Math.round(sidebarW)))
} catch (e) {
  check('responsive flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'responsive')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
