// Dev helper (not part of npm run e2e): does quitting hang after closing one of two Claude sessions? Old features only.
// Usage: FANOUT_E2E_PACKAGED=1 [WT_APP_BIN=<binary>] node e2e/quit-stress.mjs   (prints HANG or ok)
import { addProjectAndWorktree, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('quitstress')
const { app, page, pid } = await launch(sb)
try {
  await addProjectAndWorktree(page, app, sb, 'qs-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.locator('[data-testid="new-claude"]').first().click()
  await page.waitForFunction(() => document.querySelectorAll('.tab.claude').length === 2)
  await sleep(3000)
  await page.locator('.tab.claude .tab-x').last().click()
  await sleep(1500)
} finally {
  await closeApp(app, pid, 'quitstress')
  sb.cleanup()
}
console.log(failed() ? 'RESULT HANG' : 'RESULT ok')
