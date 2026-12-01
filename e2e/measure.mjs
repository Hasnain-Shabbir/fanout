// Dev helper: measure terminal geometry vs its container (diagnoses clipped bottom rows).
import { addProjectAndWorktree, closeApp, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'
const sb = makeSandbox('measure')
const { app, page, pid } = await launch(sb)
const dump = async (label) => {
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)?.getBoundingClientRect()
    const pick = (b) => b && { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }
    const t = q('.term[data-visible="true"]')
    const rows = document.querySelector('.term[data-visible="true"] .xterm-rows')
    return { termarea: pick(q('.termarea')), term: pick(t), screen: pick(q('.term[data-visible="true"] .xterm-screen')), statusbar: pick(q('.statusbar')), window: innerHeight, rowCount: rows?.children.length, scrollH: document.querySelector('.termarea')?.scrollHeight }
  })
  console.log(label, JSON.stringify(r))
}
try {
  await addProjectAndWorktree(page, app, sb, 'wt-a')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await sleep(800)
  await dump('single')
  await page.locator('[data-testid="split-right"]').first().click()
  await sleep(1200)
  await dump('split')
} finally {
  await closeApp(app, pid, 'measure')
  sb.cleanup()
}
