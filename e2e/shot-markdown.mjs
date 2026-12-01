// Dev helper (not part of `npm run e2e`): the REAL markdown styling on a raw sample, in a fake-claude terminal, after the readable preset.
// Usage: node e2e/shot-markdown.mjs <raw-file> <out.png> [regex that marks the end of the file's output]
import { addProjectAndWorktree, closeApp, launch, makeSandbox, sleep, typeInTerm, waitTerm } from './harness.mjs'

const [raw, out, waitFor = '^```$'] = process.argv.slice(2)
const sb = makeSandbox('shot-markdown')
const { app, page, pid } = await launch(sb)
try {
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined)
  await addProjectAndWorktree(page, app, sb, 'reading')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('[data-testid="open-settings"]')
  await page.click('[data-testid="set-readable"]')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await sleep(600)
  await typeInTerm(page, `clear`)
  await page.keyboard.press('Enter')
  await typeInTerm(page, `cat:${raw}`)
  await page.keyboard.press('Enter')
  await waitTerm(page, new RegExp(waitFor, 'm'))
  await sleep(800)
  await page.screenshot({ path: out, clip: { x: 264, y: 80, width: 1176, height: 560 } })
} finally {
  await closeApp(app, pid, 'shot-markdown')
  sb.cleanup()
}
