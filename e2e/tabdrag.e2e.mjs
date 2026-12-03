// Dragging tabs: reorder inside a pane (last tab to the first place) and move between split panes, without creating extra panes.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('tabdrag')
const { app, page, pid } = await launch(sb)
const panes = () => page.locator('[data-testid="pane-head"]').count()
const tabKinds = (pane) => page.locator('[data-testid="pane-head"]').nth(pane).locator('.tab').evaluateAll((els) => els.map((e) => e.dataset.kind))
try {
  await addProjectAndWorktree(page, app, sb, 'tabdrag-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.keyboard.press('Meta+Shift+T')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"] .tab.claude').length === 2)
  check('Cmd+Shift+T opens a second Claude session in the focused pane', true)
  await page.locator('[data-testid="new-shell"]').first().click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"] .tab').length === 3)
  check('starts as claude, claude, shell', (await tabKinds(0)).join() === 'claude,claude,shell', (await tabKinds(0)).join())

  const head0 = page.locator('[data-testid="pane-head"]').first()
  await head0.locator('.tab').nth(2).dragTo(head0.locator('.tab').nth(0), { targetPosition: { x: 4, y: 10 } })
  await sleep(300)
  check('the last tab moves to the first place', (await tabKinds(0)).join() === 'shell,claude,claude', (await tabKinds(0)).join())
  check('no extra pane was created', (await panes()) === 1, String(await panes()))

  await page.locator('[data-testid="split-right"]').first().click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)
  await page.locator('[data-testid="pane-head"]').nth(1).locator('[data-testid="new-shell"]').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]')[1].querySelectorAll('.tab').length >= 2)
  const before = [(await tabKinds(0)).length, (await tabKinds(1)).length]
  const from = page.locator('[data-testid="pane-head"]').nth(0).locator('.tab').nth(1)
  await from.dragTo(page.locator('[data-testid="pane-head"]').nth(1).locator('.tab').nth(0), { targetPosition: { x: 4, y: 10 } })
  await sleep(300)
  check('a tab moves to another pane at the chosen slot', (await tabKinds(0)).length === before[0] - 1 && (await tabKinds(1)).length === before[1] + 1, `${await tabKinds(0)} | ${await tabKinds(1)}`)
  check('still two panes', (await panes()) === 2, String(await panes()))
} catch (e) {
  check('tab drag flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'tabdrag')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
