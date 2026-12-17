// New worktree name: typed text becomes a valid folder name, a taken folder is caught as you type (with a free
// suggestion), and a worktree whose folder was deleted by hand shows as "missing" and can be cleaned up (git worktree prune).
import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, newWorktreeButton } from './harness.mjs'

const sb = makeSandbox('wtname')
const { app, page, pid } = await launch(sb)
const wtDir = join(`${sb.repo}-worktrees`, 'dev')
const state = () => page.getAttribute('[data-testid="wt-name-check"]', 'data-state')
const waitState = (s) => page.waitForFunction((v) => document.querySelector('[data-testid="wt-name-check"]')?.getAttribute('data-state') === v, s, { timeout: 10000 })
const openDialog = async () => {
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
}
try {
  await addProjectAndWorktree(page, app, sb, 'dev')
  check('worktree dev created', existsSync(wtDir))
  execFileSync('git', ['switch', '-q', '-c', 'other'], { cwd: wtDir })

  await openDialog()
  await page.fill('[data-testid="wt-name"]', 'dev')
  await waitState('conflict')
  const msg = await page.textContent('[data-testid="wt-conflict"]')
  check('a folder still used by a worktree on another branch is caught as you type', msg.includes('now on branch other'), msg)
  check('create is disabled while the name is taken', await page.isDisabled('button:has-text("Create & open")'))
  await page.click('[data-testid="wt-name-suggest"]')
  await waitState('free')
  check('the suggestion is a free name', (await page.inputValue('[data-testid="wt-name"]')) === 'dev-2')

  await page.fill('[data-testid="wt-name"]', 'provider and specialties')
  await waitState('free')
  const folder = await page.textContent('[data-testid="wt-folder"]')
  check('spaces become a valid folder name', folder.includes('provider-and-specialties'), folder)
  check('create is enabled for a valid free name', !(await page.isDisabled('button:has-text("Create & open")')))
  await page.click('button:has-text("Cancel")')

  rmSync(wtDir, { recursive: true, force: true })
  const row = page.locator('.project-row').nth(0)
  await row.hover()
  await row.locator('[data-testid="project-more"]').click({ force: true })
  await page.click('text=Refresh')
  await page.waitForSelector('[data-testid="wt-missing"]', { timeout: 10000 })
  check('a worktree whose folder was deleted shows as missing', true)

  await openDialog()
  await page.fill('[data-testid="wt-name"]', 'dev')
  await waitState('conflict')
  check('the dialog explains a deleted-but-registered worktree', (await page.textContent('[data-testid="wt-conflict"]')).includes('folder was deleted'))
  page.once('dialog', (d) => void d.accept())
  await page.click('[data-testid="wt-prune"]')
  await waitState('free')
  check('Clean up (after confirm) frees the name', (await state()) === 'free')
  await page.click('button:has-text("Cancel")')
  const list = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: sb.repo, encoding: 'utf8' })
  check('git no longer lists the missing worktree', !list.includes(wtDir), list)
} catch (e) {
  check('wtname flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'wtname')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
