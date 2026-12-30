// Clean up worktrees: the list, the confirmation that names files, refusal after a change, removal with untracked files.
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, waitTerm } from './harness.mjs'

const sb = makeSandbox('cleanup')
const { app, page, pid } = await launch(sb)
const row = (b) => `[data-testid="cleanup-row"][data-branch="${b}"]`
try {
  await addProjectAndWorktree(page, app, sb, 'dirty-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const dirty = join(sb.root, 'repo-worktrees/dirty-wt')
  const repo = join(sb.root, 'repo')
  const clean = join(sb.root, 'repo-worktrees/clean-wt')
  execFileSync('git', ['worktree', 'add', '-qb', 'clean-wt', clean], { cwd: repo })
  writeFileSync(join(dirty, 'note.md'), 'mine\n')
  writeFileSync(join(dirty, 'README.md'), 'edited\n')

  await page.click('[data-testid="open-cleanup"]')
  await page.waitForSelector(row('dirty-wt'))
  check('every worktree is listed, never the main checkout', (await page.locator('[data-testid="cleanup-row"]').count()) === 2 && (await page.locator(row('main')).count()) === 0)
  const facts = await page.textContent(row('dirty-wt'))
  check('a row says what is in it and what runs there', facts.includes('1 changed') && facts.includes('1 untracked') && facts.includes('1 open session'), facts)

  await page.click('[data-testid="cleanup-all"]')
  await page.click('[data-testid="cleanup-review"]')
  const confirm = await page.textContent('[data-testid="cleanup-confirm"]')
  check('the confirmation names the files that will be lost', confirm.includes('README.md') && confirm.includes('note.md') && confirm.includes('will be ended'), confirm)

  // Something new appears while the confirmation is on screen.
  writeFileSync(join(dirty, 'late.txt'), 'late\n')
  await page.click('[data-testid="cleanup-delete"]')
  await page.waitForSelector('[data-testid="cleanup-notes"]')
  check('a worktree that changed since is kept, the other one removed', existsSync(join(dirty, 'late.txt')) && !existsSync(clean))
  check('and it says why', (await page.textContent('[data-testid="cleanup-notes"]')).includes('changed since you looked'))

  await page.waitForSelector(row('dirty-wt'))
  await page.click(`${row('dirty-wt')} input`)
  await page.click('[data-testid="cleanup-review"]')
  await page.click('[data-testid="cleanup-delete"]')
  await page.waitForSelector('text=No worktrees besides the main checkouts.')
  check('a worktree with untracked changes is removed after confirming', !existsSync(dirty))
  await page.waitForSelector('.tab[data-kind="claude"]', { state: 'detached' })
  check('its tabs close and the branch stays', execFileSync('git', ['branch', '--list', 'dirty-wt'], { cwd: repo }).toString().includes('dirty-wt'))
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-testid="cleanup-dialog"]', { state: 'detached' })
  check('Esc closes it', true)
} catch (e) {
  check('cleanup flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'cleanup')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
