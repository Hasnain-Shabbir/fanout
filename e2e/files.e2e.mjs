// Explorer (sidebar) + Files tab (editor): the worktree's tracked + untracked (not ignored) files as a folder tree with git badges; filter; click opens the in-app editor (edit + save); closing kills nothing.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, ptyChildren, settledPtyCount, sleep, waitTerm } from './harness.mjs'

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
  await page.waitForSelector('[data-testid="fv-explorer"] [data-testid="fv-folder"]')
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
  await page.waitForSelector('[data-testid="fv-tab"][data-path="deep/er/leaf.ts"] >> visible=true')
  check('clicking a file opens it in the in-app editor', (await page.textContent('[data-testid="code-editor"] .cm-content')).includes('export {}'))
  await page.click('[data-testid="code-editor"] .cm-content')
  await page.keyboard.press('Meta+ArrowDown')
  await page.keyboard.type('// edited')
  await page.waitForSelector('[data-testid="fv-tab-dirty"]')
  check('typing marks the tab unsaved', true)
  await page.keyboard.press('Meta+s')
  await page.waitForSelector('[data-testid="fv-tab-dirty"]', { state: 'detached' })
  check('Cmd+S saves the file on disk', readFileSync(join(wt, 'deep/er/leaf.ts'), 'utf8').includes('// edited'))
  writeFileSync(join(wt, 'deep/er/leaf.ts'), 'export {}\n') // back to committed, so the changed-only checks below are unaffected
  await page.click('[data-testid="fv-open-vscode"]')
  let log = ''
  for (let i = 0; i < 100 && !log.includes('leaf.ts'); i++) {
    await sleep(100)
    try { log = readFileSync(join(sb.root, 'code-args.log'), 'utf8') } catch { /* not written yet */ }
  }
  check('the external-editor button still opens VS Code', log.includes('deep/er/leaf.ts'), log)

  // Changed folders open by themselves; the changed-only view lists just the changed and new files in their folders.
  await page.fill('[data-testid="fv-filter"]', '')
  check('a folder holding a change is open on first load (the deleted file is visible)', (await page.locator('[data-testid="fv-file"][data-path="src/app.ts"]').count()) === 1)
  await page.click('[data-testid="fv-changed-only"]')
  await page.waitForFunction(() => !document.querySelector('[data-testid="fv-file"][data-path="deep/er/leaf.ts"]'))
  const only = await page.locator('[data-testid="fv-file"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-path')).sort())
  check('changed-only lists exactly the changed and new files', JSON.stringify(only) === JSON.stringify(['README.md', 'fresh.md', 'src/app.ts']), JSON.stringify(only))
  await page.click('[data-testid="fv-changed-only"]')

  // A brand-new feature file in a brand-new folder shows up where it belongs after a refresh, folders already open.
  mkdirSync(join(wt, 'feature/ui'), { recursive: true })
  writeFileSync(join(wt, 'feature/ui/Widget.tsx'), 'export const W = 1\n')
  await page.click('[data-testid="fv-refresh"]')
  await page.waitForSelector('[data-testid="fv-file"][data-path="feature/ui/Widget.tsx"]', { timeout: 10000 })
  check('a new file appears inside its (auto-opened) folders', true)

  // Diff tab -> Show in tree reveals and selects the file.
  await page.click('[data-testid="open-diff"]')
  await page.waitForSelector('[data-testid="diff-file-feature/ui/Widget.tsx"]', { timeout: 10000 })
  await page.click('[data-testid="diff-file-feature/ui/Widget.tsx"]')
  await page.click('[data-testid="diff-reveal"]')
  await page.waitForSelector('[data-testid="fv-explorer"] [data-testid="fv-file"][data-path="feature/ui/Widget.tsx"][data-selected="true"]', { timeout: 10000 })
  check('"Show in tree" opens the tree on that file, selected', true)

  await page.click('.tab[data-kind="files"] .tab-x')
  await page.waitForSelector('[data-testid="files-view"]', { state: 'detached' }).catch(() => {})
  await sleep(500)
  { const n = await settledPtyCount(pid, procsBefore); check('closing the files tab kills no process', n === procsBefore, `${n} vs ${procsBefore}`) }
} catch (e) {
  check('files flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'files')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
