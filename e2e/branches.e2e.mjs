// Branch picker in the New worktree dialog: searchable, keyboard friendly, never submits the form, opens an existing branch.
import { execFileSync } from 'node:child_process'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, newWorktreeButton, sleep, stubFolderPicker } from './harness.mjs'

const sb = makeSandbox('branches')
const { app, page, pid } = await launch(sb)
const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: sb.repo })
try {
  g('branch', 'feature/login')
  g('branch', 'feature/billing')
  g('branch', 'hotfix-1')
  await stubFolderPicker(app, sb.repo)
  await page.click('[data-testid="add-project"]')
  await page.waitForSelector('.project-name')
  await newWorktreeButton(page, 0)
  await page.waitForSelector('[data-testid="branch-base"] .bsel-val:not(.ph)')
  check('base defaults to the default branch and is tagged', (await page.textContent('[data-testid="branch-base"]')).includes('default'), await page.textContent('[data-testid="branch-base"]'))

  await page.click('[data-testid="branch-base"]')
  await page.waitForSelector('[data-testid="bsel-search"]')
  check('the list shows every branch', (await page.locator('[data-testid="bsel-item"]').count()) === 4, String(await page.locator('[data-testid="bsel-item"]').count()))
  await page.fill('[data-testid="bsel-search"]', 'feat')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="bsel-item"]').length === 2)
  check('typing filters the list', true)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="bsel-search"]', { state: 'detached' })
  const picked = await page.textContent('[data-testid="branch-base"] .bsel-val')
  check('arrow + Enter picks a branch and closes the list', picked.startsWith('feature/'), picked)
  check('Enter in the search did not submit the dialog', (await page.locator('.modal').count()) === 1)

  await page.click('[data-testid="branch-base"]')
  await page.fill('[data-testid="bsel-search"]', 'zzzz')
  check('no match shows a message', (await page.locator('.bsel-none').count()) === 1)
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-testid="bsel-search"]', { state: 'detached' })
  check('Escape closes the list but keeps the dialog', (await page.locator('.modal').count()) === 1)

  await page.setViewportSize?.({ width: 1000, height: 700 })
  await page.click('text=Use an existing branch')
  await page.click('[data-testid="branch-existing"]')
  await page.click('[data-testid="bsel-item"]:has-text("hotfix-1")')
  await page.fill('input[placeholder="auth"]', 'hotfix-wt')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="hotfix-1"]', { timeout: 20000 }).catch(async (e) => { throw new Error(`${e.message}\nDIALOG: ${await page.locator('.modal').allTextContents()}`) })
  check('creating a worktree from an existing branch via the picker works', true)
  await sleep(200)
} catch (e) {
  check('branches flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'branches')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
