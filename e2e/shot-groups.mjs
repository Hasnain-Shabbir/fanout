// Dev helper (not part of npm run e2e): screenshot the sidebar with a running group.
import { addProjectAndWorktree, closeApp, launch, makeSandbox, newWorktreeButton, sleep } from './harness.mjs'
const out = process.argv[2]
const sb = makeSandbox('shotgroups')
const { app, page, pid } = await launch(sb)
try {
  await page.setViewportSize({ width: 1300, height: 760 }).catch(() => undefined)
  await addProjectAndWorktree(page, app, sb, 'fe-wt')
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', 'be-wt')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="be-wt"]')
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-form"]')
  await page.fill('[data-testid="group-name-input"]', 'F01 Auth')
  await page.selectOption('[data-testid="group-wt-0"]', { label: 'repo / fe-wt' })
  await page.selectOption('[data-testid="group-wt-1"]', { label: 'repo / be-wt' })
  await page.click('[data-testid="group-create"]')
  await page.waitForSelector('[data-testid="group-detail"]')
  await page.screenshot({ path: out.replace('.png', '-dialog.png') })
  await page.click('[data-testid="group-open"]')
  await page.waitForSelector('[data-testid="sb-group-F01 Auth"]')
  await page.waitForFunction(() => /Frontend idle · Backend idle/.test(document.querySelector('[data-testid="sb-group-line-F01 Auth"]')?.textContent ?? ''), null, { timeout: 20000 })
  await sleep(2000) // let the sessions settle before ringing the bell
  await page.locator('.term[data-focused="true"] textarea').focus()
  await page.keyboard.type('bell\n')
  try {
    await page.waitForFunction(() => /needs input/.test(document.querySelector('[data-testid="sb-group-line-F01 Auth"]')?.textContent ?? ''), null, { timeout: 12000 })
  } catch (e) {
    console.log('LINE:', await page.textContent('[data-testid="sb-group-line-F01 Auth"]'))
    console.log('FOCUSED:', await page.evaluate(() => document.activeElement?.className + ' / ' + document.querySelector('.term[data-focused="true"]')?.dataset.pty))
    console.log('TERMTEXT:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.term[data-visible="true"]')].map((t) => t.querySelector('.xterm-rows')?.innerText.slice(-80)))))
    await page.screenshot({ path: out.replace('.png', '-fail.png') })
    throw e
  }
  await sleep(300)
  await page.screenshot({ path: out })
} finally {
  await closeApp(app, pid, 'shotgroups')
  sb.cleanup()
}
