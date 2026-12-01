// Offline: the app makes no network requests at all (startup, adding a project, worktrees, tabs, dialogs), so it opens and works
// with no internet. Every request of the window is recorded; only the app's own files may appear.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('offline')
const { app, page, pid } = await launch(sb)
try {
  await app.evaluate(({ session }) => {
    globalThis.__reqs = []
    session.defaultSession.webRequest.onBeforeRequest((d, cb) => {
      globalThis.__reqs.push(d.url)
      cb({})
    })
  })
  await page.reload() // restart the renderer so its whole startup is recorded
  await page.waitForSelector('.sidebar', { timeout: 20000 })
  await addProjectAndWorktree(page, app, sb, 'off-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('[data-testid="open-diff"]')
  await page.click('[data-testid="open-files"]')
  await page.click('[data-testid="open-reply"]')
  await page.click('[data-testid="open-servers"]')
  await page.waitForSelector('[data-testid="servers-dialog"]')
  await sleep(800)
  const reqs = await app.evaluate(() => globalThis.__reqs)
  const remote = reqs.filter((u) => !/^(file|data|blob|devtools|chrome-extension):/.test(u))
  check('the renderer reloaded with the sidebar and used the app', reqs.length > 0, String(reqs.length))
  check('no request leaves the app (no http/https/ws anywhere)', remote.length === 0, JSON.stringify(remote.slice(0, 5)))
} catch (e) {
  check('offline flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'offline')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
