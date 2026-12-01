// Dev helper (not part of `npm run e2e`): launch the built app against a throwaway sandbox, tile 4 panes and save screenshots to /tmp/wt-shots.
import { mkdirSync } from 'node:fs'
import { addProjectAndWorktree, addProjectWithWorktree, closeApp, launch, makeExtraRepo, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('shot')
const backend = makeExtraRepo(sb, 'safer-health-backend')
const { app, page, pid } = await launch(sb)
mkdirSync('/tmp/wt-shots', { recursive: true })
try {
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined)
  await addProjectAndWorktree(page, app, sb, 'auth-feature')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await addProjectWithWorktree(page, app, backend, 1, 'feat-rate-limit')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('.wt-row[data-wt="auth-feature"]')
  await page.locator('[data-testid="new-claude"]').first().click()
  await sleep(1200)
  await page.screenshot({ path: '/tmp/wt-shots/1-single.png' })
  await page.locator('.wt-row[data-wt="auth-feature"]').hover()
  await page.screenshot({ path: '/tmp/wt-shots/2-hover.png', clip: { x: 0, y: 0, width: 300, height: 400 } })
  await page.locator('[data-testid="split-right"]').first().click()
  await page.locator('[data-testid="split-down"]').first().click()
  await sleep(1500)
  await page.click('[data-testid="tile-grid"]')
  await sleep(800)
  await page.screenshot({ path: '/tmp/wt-shots/3-tiled.png' })
  const row = page.locator('.project-row').first()
  await row.hover()
  await row.locator('[data-testid="project-more"]').click()
  await page.screenshot({ path: '/tmp/wt-shots/4-menu.png' })
} finally {
  await closeApp(app, pid, 'shot')
  sb.cleanup()
}
