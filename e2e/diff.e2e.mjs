// Diff pane: real changes in a worktree show up as files + patches; modes, split view, refresh; closing it kills nothing.
import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, ptyChildren, settledPtyCount, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('diff')
const { app, page, pid } = await launch(sb)
const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd }).toString()
try {
  await addProjectAndWorktree(page, app, sb, 'diff-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/diff-wt')

  // One committed change on the branch, plus uncommitted work: modified, deleted, untracked.
  writeFileSync(join(wt, 'committed.txt'), 'already committed\n')
  g(wt, 'add', '.')
  g(wt, 'commit', '-q', '-m', 'on branch')
  writeFileSync(join(wt, 'README.md'), 'hello\nsecond line\n')
  rmSync(join(wt, 'src/app.ts'))
  writeFileSync(join(wt, 'brand-new.txt'), 'new file body\n')
  const procsBefore = ptyChildren(pid).length

  await page.click('[data-testid="open-diff"]')
  await page.waitForSelector('[data-testid="diff-view"][data-visible="true"]')
  await page.waitForSelector('[data-testid="diff-file-README.md"]')
  check('uncommitted files are listed with their status', (await page.getAttribute('[data-testid="diff-file-README.md"]', 'data-status')) === 'M' && (await page.getAttribute('[data-testid="diff-file-src/app.ts"]', 'data-status')) === 'D' && (await page.getAttribute('[data-testid="diff-file-brand-new.txt"]', 'data-status')) === 'U')
  check('a file already committed is not in the uncommitted list', (await page.locator('[data-testid="diff-file-committed.txt"]').count()) === 0)
  check('the summary counts files', /3 files/.test(await page.textContent('[data-testid="diff-summary"]')), await page.textContent('[data-testid="diff-summary"]'))

  // The first file is selected; click README and read its patch.
  await page.click('[data-testid="diff-file-README.md"]')
  await page.waitForFunction(() => document.querySelector('[data-testid="diff-lines"]')?.textContent?.includes('second line'))
  check('the patch shows the added line', (await page.locator('[data-testid="diff-lines"] .dl.add').allTextContents()).some((t) => t.includes('second line')))

  await page.click('[data-testid="diff-file-src/app.ts"]')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="diff-lines"] .dl.del').length >= 2)
  check('a deleted file shows its removed lines', true)
  await page.click('[data-testid="diff-file-brand-new.txt"]')
  await page.waitForFunction(() => document.querySelector('[data-testid="diff-lines"]')?.textContent?.includes('new file body'))
  check('an untracked file shows as all-added', (await page.locator('[data-testid="diff-lines"] .dl.add').count()) === 1)

  // Split view.
  await page.click('[data-testid="diff-view-toggle"]')
  await page.waitForSelector('.ds-row')
  check('split view renders side-by-side rows', (await page.locator('.ds-row').count()) >= 1)
  await page.click('[data-testid="diff-view-toggle"]')

  // Branch vs base also lists what the branch committed.
  await page.click('[data-testid="diff-mode-branch"]')
  await page.waitForSelector('[data-testid="diff-file-committed.txt"]')
  check('branch mode includes the committed file and names the base', /base\s*main/.test(await page.textContent('[data-testid="diff-summary"]')), await page.textContent('[data-testid="diff-summary"]'))
  await page.click('[data-testid="diff-mode-changes"]')
  await page.waitForFunction(() => !document.querySelector('[data-testid="diff-file-committed.txt"]'))

  // Refresh picks up a new change.
  writeFileSync(join(wt, 'later.txt'), 'added after opening\n')
  await page.click('[data-testid="diff-refresh"]')
  await page.waitForSelector('[data-testid="diff-file-later.txt"]')
  check('Refresh shows a file changed after the pane was opened', true)

  // Filter.
  await page.fill('.diff-filter', 'later')
  check('the filter narrows the list', (await page.locator('.diff-file').count()) === 1)
  await page.fill('.diff-filter', '')

  // Safety: main only serves files in the current change list.
  const err = await page.evaluate(async (path) => {
    const { config } = await window.api.getConfig()
    try {
      await window.api.diffFile(config.projects[0].id, path, 'changes', '../../etc/passwd')
      return 'allowed'
    } catch (e) {
      return String(e.message ?? e)
    }
  }, wt)
  check('a path outside the change list is refused', /no longer changed/.test(err), err)

  // Closing the diff tab keeps the terminals alive and re-opening reuses nothing stale.
  await page.locator('.tab[data-kind="diff"] .tab-x').click()
  await page.waitForSelector('[data-testid="diff-view"]', { state: 'detached' })
  await sleep(300)
  { const n = await settledPtyCount(pid, procsBefore); check('closing the diff tab kills no process', n === procsBefore, `${n} vs ${procsBefore}`) }
  check('the Claude terminal is back and usable', (await page.locator('.term[data-visible="true"]').count()) === 1)

  // Keyboard shortcut opens it from the terminal.
  await page.keyboard.press('Meta+Shift+D')
  await page.waitForSelector('[data-testid="diff-view"][data-visible="true"]')
  check('Cmd+Shift+D opens the diff', true)
} catch (e) {
  check('diff flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'diff')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
