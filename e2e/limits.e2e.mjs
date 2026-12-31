// Plan limits: the status bar shows them, and at the limit a working terminal and chat are interrupted.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, seedConfig, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('limits')
seedConfig(sb, { settings: { notifyEnabled: false, notifySounds: { 'needs-input': 'none', finished: 'none' } } })
writeFileSync(join(sb.sessions, 'usage'), '99')
const { app, page, pid } = await launch(sb)
const banner = '[data-testid="limit-banner"]'
const bannerSays = (text) => page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [banner, text], { timeout: 15000 })
try {
  await addProjectAndWorktree(page, app, sb, 'limit-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.waitForSelector(banner)
  check('the status bar shows the session limit', (await page.textContent('[data-testid="limits"]')).includes('99%'))
  check('the banner names the limit', (await page.textContent(banner)).includes('Session limit reached'))

  await typeInTerm(page, 'busy\r')
  await waitTerm(page, /INTERRUPTED/)
  check('a working terminal is interrupted', true)
  await bannerSays('Stopped: repo / limit-wt')
  check('the banner says what was stopped', true)

  await page.click('[data-testid="new-chat"] >> nth=0')
  await page.fill('[data-testid="chat-input"]', 'take your time')
  await page.press('[data-testid="chat-input"]', 'Enter')
  await page.waitForSelector('[data-testid="chat-working"]', { state: 'detached', timeout: 15000 })
  check('a working chat is stopped', true)

  await page.click('[data-testid="limit-continue"]')
  await page.waitForSelector(banner, { state: 'detached' })
  await page.fill('[data-testid="chat-input"]', 'take your time')
  await page.press('[data-testid="chat-input"]', 'Enter')
  await page.waitForTimeout(2000)
  check('after choosing to continue, work is left alone', (await page.locator('[data-testid="chat-working"]').count()) === 1)
} catch (e) {
  check('the limit flow runs', false, e.message)
} finally {
  await closeApp(app, pid)
}
process.exit(failed() ? 1 : 0)
