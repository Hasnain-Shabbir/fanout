// Dev helper (not part of npm run e2e): which step of the group scenario makes quitting hang?
// VARIANT=A quit right after opening the group | B close one group tab, then quit | C insert a handoff prompt (no Enter), then quit
import { addProjectAndWorktree, closeApp, failed, launch, makeSandbox, newWorktreeButton, sleep } from './harness.mjs'

const variant = process.env.VARIANT ?? 'A'
const sb = makeSandbox('quitgroup')
const { app, page, pid } = await launch(sb)
try {
  await addProjectAndWorktree(page, app, sb, 'fe-wt')
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', 'be-wt')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="be-wt"]')
  await sleep(500)
  while ((await page.locator('.tab .tab-x').count()) > 0) await page.locator('.tab .tab-x').first().click({ force: true })
  await sleep(500)
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-form"]')
  await page.fill('[data-testid="group-name-input"]', 'F01 Auth')
  await page.selectOption('[data-testid="group-wt-0"]', { label: 'repo / fe-wt' })
  await page.selectOption('[data-testid="group-wt-1"]', { label: 'repo / be-wt' })
  await page.click('[data-testid="group-create"]')
  await page.waitForSelector('[data-testid="group-detail"]')
  await page.click('[data-testid="group-open"]')
  await page.waitForFunction(() => document.querySelectorAll('.tab.claude').length === 2)
  await sleep(3000)
  if (variant === 'B') {
    await page.locator('.tab.claude .tab-x').last().click()
    await sleep(1500)
  }
  if (variant === 'C') {
    await page.click('[data-testid="group-menu"]')
    await page.locator('[data-testid^="gp-tell-"]').first().click()
    await page.click('[data-testid="group-prompt-insert"]')
    await sleep(1500)
  }
} finally {
  await closeApp(app, pid, 'quitgroup')
  sb.cleanup()
}
console.log(failed() ? 'RESULT HANG' : 'RESULT ok')
