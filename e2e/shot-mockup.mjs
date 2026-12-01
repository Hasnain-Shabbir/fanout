// Dev helper (not part of `npm run e2e`): renders a hand-styled "after" mockup next to the raw "before" in the real terminal.
// Usage: node e2e/shot-mockup.mjs <raw-file> <styled-file> <out-dir> <name>. Throwaway sandbox only; the styled file is ANSI written by hand (a mockup, not a built feature).
import { mkdirSync } from 'node:fs'
import { addProjectAndWorktree, closeApp, launch, makeSandbox, openShellTab, sleep, typeInTerm, waitTerm } from './harness.mjs'

const [raw, styled, outDir, name] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sb = makeSandbox('shot-mockup')
const { app, page, pid } = await launch(sb)
const show = async (file, marker) => {
  await typeInTerm(page, `clear; cat '${file}'; echo ${marker}`)
  await page.keyboard.press('Enter')
  await waitTerm(page, new RegExp(`^${marker}$`, 'm'))
  await sleep(400)
}
try {
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined)
  await addProjectAndWorktree(page, app, sb, 'reading')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await openShellTab(page)
  await sleep(800)
  await show(raw, 'END-RAW')
  await page.screenshot({ path: `${outDir}/${name}-before.png`, clip: { x: 264, y: 80, width: 1176, height: 560 } })
  await page.click('[data-testid="open-settings"]')
  await page.click('[data-testid="set-readable"]')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await sleep(600)
  await show(styled, 'END-STYLED')
  await page.screenshot({ path: `${outDir}/${name}-after.png`, clip: { x: 264, y: 80, width: 1176, height: 560 } })
} finally {
  await closeApp(app, pid, 'shot-mockup')
  sb.cleanup()
}
