// Rename flows: project, worktree (display name only), tab. Throwaway repo + data dir via the harness.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, projectMenu, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('rename')
const { app, page, pid } = await launch(sb)
const cfg = () => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
const rename = async (text) => {
  await page.waitForSelector('[data-testid="rename-input"]')
  await page.fill('[data-testid="rename-input"]', text)
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="rename-dialog"]', { state: 'detached' })
}
try {
  await addProjectAndWorktree(page, app, sb, 'auth-feature')
  await waitTerm(page, /FAKE-CLAUDE-READY/)

  // Worktree: display name only; the git branch stays.
  await page.hover('.wt-row[data-wt="auth-feature"]')
  await page.click('.wt-row[data-wt="auth-feature"] [data-testid="wt-more"]')
  await page.click('[data-testid="wt-rename"]')
  await rename('Login rewrite')
  await page.waitForFunction(() => [...document.querySelectorAll('.wt-name')].some((e) => e.textContent?.includes('Login rewrite')))
  check('worktree shows the new display name', true)
  check('worktree name is saved in config', Object.values(cfg().projects[0].worktreeNames ?? {}).includes('Login rewrite'))
  const branches = execFileSync('git', ['branch', '--list'], { cwd: sb.repo }).toString()
  check('the real git branch is untouched', branches.includes('auth-feature') && !branches.includes('Login'), branches)

  // Reset by saving empty.
  await page.hover('.wt-row[data-wt="auth-feature"]')
  await page.click('.wt-row[data-wt="auth-feature"] [data-testid="wt-more"]')
  await page.click('[data-testid="wt-rename"]')
  await rename('')
  await sleep(300)
  check('empty name resets to the branch', !cfg().projects[0].worktreeNames && (await page.locator('.wt-row[data-wt="auth-feature"] .wt-name').textContent())?.includes('auth-feature') === true)

  // Tab: double-click renames the tab.
  await page.locator('.tab').first().dblclick()
  await rename('my claude')
  await page.waitForFunction(() => document.querySelector('.tab .tab-title')?.textContent === 'my claude')
  check('double-click renames a tab', true)

  // Project.
  await projectMenu(page, 'project-rename')
  await rename('Renamed project')
  await page.waitForFunction(() => document.querySelector('.project-name')?.textContent === 'Renamed project')
  check('project renamed (and saved)', cfg().projects[0].name === 'Renamed project')
} catch (e) {
  check('rename flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'rename')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
