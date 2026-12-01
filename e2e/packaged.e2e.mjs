// Smoke test of the PACKAGED app (dist/mac-arm64/WT Code.app): launches, adds a project, creates a worktree,
// terminal shows claude/prompt, quits without leaving pty processes. Same sandbox rules as the other e2e files.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { addProjectAndWorktree, APP_BIN, check, closeApp, failed, launch, makeSandbox, openShellTab, ptyChildren, sleep, waitTerm } from './harness.mjs'

check('packaged app exists (run `npm run package` first)', existsSync(APP_BIN), APP_BIN)
if (existsSync(APP_BIN)) {
  const arch = execFileSync('file', [APP_BIN]).toString()
  check('packaged binary is arm64', /arm64/.test(arch), arch.trim())
  const sb = makeSandbox('pkg')
  const { app, page, pid } = await launch(sb, { packaged: true })
  try {
    await addProjectAndWorktree(page, app, sb, 'pk')
    const t = await waitTerm(page, /FAKE-CLAUDE-READY/)
    check('packaged: new worktree opens a terminal running claude (node-pty works from app.asar.unpacked)', /cwd: .*repo-worktrees\/pk/.test(t))
    await openShellTab(page)
    check('packaged: shell tab shows a prompt', true)
    await page.keyboard.press('Meta+Comma')
    await page.waitForSelector('[data-testid="settings-dialog"]')
    check('packaged: settings dialog opens with ⌘,', true)
    await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
    await page.click('[data-testid="open-files"]')
    await page.waitForSelector('[data-testid="fv-file"] img', { timeout: 15000 })
    const icons = await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll('[data-testid="fv-file"] img, [data-testid="fv-folder"] img')]
      await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)))
      return { total: imgs.length, loaded: imgs.filter((i) => i.naturalWidth > 0).length }
    })
    check('packaged: file and folder icons load (CSP + file:// + copied svgs)', icons.total > 0 && icons.loaded === icons.total, JSON.stringify(icons))
    check('packaged: 2 pty processes alive before quit', ptyChildren(pid).length === 2, JSON.stringify(ptyChildren(pid)))
  } catch (e) {
    check('packaged: ran without exception', false, String(e).split('\n').slice(0, 4).join(' | '))
  } finally {
    await closeApp(app, pid, 'packaged')
    await sleep(800)
    check('packaged: no orphan pty processes after quit', ptyChildren(pid).length === 0)
    sb.cleanup()
  }
}
process.exit(failed() ? 1 : 0)
