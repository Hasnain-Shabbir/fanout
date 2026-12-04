// Clean copy: select indented, bordered text in a real terminal, Cmd+Shift+C, read the clipboard.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, openShellTab, sleep, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('copy')
const { app, page, pid } = await launch(sb)
try {
  await addProjectAndWorktree(page, app, sb, 'copy-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await openShellTab(page)
  await typeInTerm(page, "printf '    │ Fix the CSV import     │\\n'\n")
  await waitTerm(page, /Fix the CSV import\s*│\s*\n?[^]*READY>\s*$/)
  await sleep(300)
  // Triple-click the printed row to select the whole line.
  const row = page.locator('.term[data-focused="true"] .xterm-rows > div', { hasText: '│ Fix the CSV import' }).last()
  const box = await row.boundingBox()
  await page.mouse.click(box.x + 60, box.y + box.height / 2, { clickCount: 3 })
  await page.keyboard.press('Meta+Shift+C')
  await sleep(300)
  const clip = await app.evaluate(({ clipboard }) => clipboard.readText()) // main-side read: the page itself has no clipboard-read permission
  check('Cmd+Shift+C copies clean text (no indent, no border)', clip === 'Fix the CSV import', JSON.stringify(clip))
} catch (e) {
  check('copy flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'copy')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
