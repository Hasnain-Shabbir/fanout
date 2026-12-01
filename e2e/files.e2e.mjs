// Files tab: the worktree's tracked + untracked (not ignored) files as a folder tree with git badges; filter; click opens the editor; closing kills nothing.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, ptyChildren, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('files')
const { app, page, pid } = await launch(sb)
const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd }).toString()
try {
  await addProjectAndWorktree(page, app, sb, 'files-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/files-wt')
  mkdirSync(join(wt, 'deep/er'), { recursive: true })
  writeFileSync(join(wt, 'deep/er/leaf.ts'), 'export {}\n')
  writeFileSync(join(wt, '.gitignore'), 'ignored-dir/\n')
  mkdirSync(join(wt, 'ignored-dir'), { recursive: true })
  writeFileSync(join(wt, 'ignored-dir/secret.txt'), 'x\n')
  g(wt, 'add', '.')
  g(wt, 'commit', '-q', '-m', 'files')
  writeFileSync(join(wt, 'README.md'), 'changed\n')
  writeFileSync(join(wt, 'fresh.md'), 'new\n')
  rmSync(join(wt, 'src/app.ts'))
  await sleep(2500) // let the terminal's process settle before counting
  const procsBefore = ptyChildren(pid).length

  await page.click('[data-testid="open-files"]')
  await page.waitForSelector('[data-testid="files-view"][data-visible="true"] [data-testid="fv-folder"]')
  check('folders are collapsed by default (leaf not rendered)', (await page.locator('[data-testid="fv-file"][data-path="deep/er/leaf.ts"]').count()) === 0)
  check('top-level files are listed', (await page.locator('[data-testid="fv-file"][data-path="fresh.md"]').count()) === 1 && (await page.locator('[data-testid="fv-file"][data-path="README.md"]').count()) === 1)
  check('ignored folders never show', (await page.locator('[data-path^="ignored-dir"]').count()) === 0)
  check('a changed file has a badge', ((await page.textContent('[data-testid="fv-file"][data-path="README.md"] .fv-badge')) ?? '') === 'M')
  check('an untracked file has a U badge', ((await page.textContent('[data-testid="fv-file"][data-path="fresh.md"] .fv-badge')) ?? '') === 'U')
  check('a folder with changes has a dot', (await page.locator('[data-testid="fv-folder"][data-path="src"] .fv-dot').count()) === 1)

  await page.click('[data-testid="fv-folder"][data-path="deep"]')
  await page.click('[data-testid="fv-folder"][data-path="deep/er"]')
  await page.waitForSelector('[data-testid="fv-file"][data-path="deep/er/leaf.ts"]')
  check('expanding folders reveals nested files', true)

  await page.fill('[data-testid="fv-filter"]', 'leaf')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="fv-file"]').length === 1)
  check('the filter narrows to matching files', (await page.getAttribute('[data-testid="fv-file"]', 'data-path')) === 'deep/er/leaf.ts')

  await page.click('[data-testid="fv-file"]')
  await sleep(800)
  const log = readFileSync(join(sb.root, 'code-args.log'), 'utf8')
  check('clicking a file opens it in the editor', log.includes('deep/er/leaf.ts'), log)

  await page.click('.tab[data-kind="files"] .tab-x')
  await page.waitForSelector('[data-testid="files-view"]', { state: 'detached' }).catch(() => {})
  await sleep(500)
  check('closing the files tab kills no process', ptyChildren(pid).length === procsBefore, `${ptyChildren(pid).length} vs ${procsBefore}`)
} catch (e) {
  check('files flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'files')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
