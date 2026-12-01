// Dev helper (not part of `npm run e2e`): screenshots of the terminal before/after the "readable preset" (Reading theme, width cap, contrast, line height).
// Usage: node e2e/shot-reading.mjs <sample-text-file> <out-dir>. Uses a throwaway sandbox only.
import { mkdirSync } from 'node:fs'
import { addProjectAndWorktree, closeApp, launch, makeSandbox, openShellTab, sleep, typeInTerm, waitTerm } from './harness.mjs'

const [sample, outDir] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sb = makeSandbox('shot-reading')
const { app, page, pid } = await launch(sb)
try {
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined)
  await addProjectAndWorktree(page, app, sb, 'reading')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await openShellTab(page)
  await sleep(800)
  await typeInTerm(page, `clear; cat '${sample}'`)
  await page.keyboard.press('Enter')
  await waitTerm(page, /Brewed for 15s/)
  await sleep(500)
  await page.screenshot({ path: `${outDir}/before.png` })
  await page.click('[data-testid="open-settings"]')
  await page.click('[data-testid="set-readable"]')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.locator('[data-testid="set-readable"]').scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${outDir}/dialog.png` })
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await sleep(800)
  await page.screenshot({ path: `${outDir}/after.png` })
} finally {
  await closeApp(app, pid, 'shot-reading')
  sb.cleanup()
}
