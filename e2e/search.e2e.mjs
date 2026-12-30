// Search across files: ⇧⌘F, options, filters, opening a result, replace all with its preview and its refusals.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, waitTerm } from './harness.mjs'

const sb = makeSandbox('search')
const { app, page, pid } = await launch(sb)
const input = '[data-testid="search-input"]'
const summary = (text) => page.waitForFunction((t) => document.querySelector('[data-testid="search-summary"]')?.textContent === t, text)
const asked = []
try {
  await addProjectAndWorktree(page, app, sb, 'find-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/find-wt')
  mkdirSync(join(wt, 'src'), { recursive: true })
  writeFileSync(join(wt, 'src/a.js'), 'const quux = 1\nlisten(quux)\n')
  writeFileSync(join(wt, 'src/b.js'), 'export const QUUX = 2\n')
  writeFileSync(join(wt, 'notes.md'), 'the quux\n')
  const read = (p) => readFileSync(join(wt, p), 'utf8')
  page.on('dialog', (d) => {
    asked.push(d.message())
    void d.accept()
  })

  await page.keyboard.press('Meta+Shift+F')
  await page.waitForSelector(input)
  check('⇧⌘F opens search with the cursor in the box', await page.locator(input).evaluate((e) => e === document.activeElement))

  await page.fill(input, 'quux')
  await summary('4 matches in 3 files')
  check('results list every file, ignoring case', (await page.locator('[data-testid="search-file"]').count()) === 3)

  await page.click('[data-testid="search-case"]')
  await summary('3 matches in 2 files')
  check('match case narrows them', true)

  await page.click('[data-testid="search-filters"]')
  await page.fill('[data-testid="search-exclude"]', '*.md')
  await summary('2 matches in 1 file')
  await page.fill('[data-testid="search-include"]', 'docs')
  await summary('No matches')
  await page.fill('[data-testid="search-include"]', 'src')
  await page.fill('[data-testid="search-exclude"]', '')
  await summary('2 matches in 1 file')
  check('include and exclude filter the files', true)

  await page.click('[data-testid="search-match"] >> nth=1')
  await page.waitForSelector('[data-testid="fv-tab"][data-path="src/a.js"]')
  await page.waitForFunction(() => document.querySelector('.cm-activeLine')?.textContent === 'listen(quux)')
  check('a result opens the file at its line', true)

  await page.click('[data-testid="search-regex"]')
  await page.fill(input, '(')
  await page.waitForSelector('[data-testid="search-error"]')
  check('a bad pattern is explained', (await page.textContent('[data-testid="search-error"]')).includes('Not a valid regular expression'))

  await page.fill(input, 'q(uu)x')
  await page.click('[data-testid="search-toggle-replace"]')
  await page.fill('[data-testid="search-replace"]', 'z$1m')
  await page.waitForSelector('[data-testid="search-match"] ins >> text=zuum')
  check('the preview shows the text before and after', (await page.textContent('[data-testid="search-match"] del >> nth=0')) === 'quux')

  // Unsaved edits in the editor must not be overwritten.
  await page.click('[data-testid="code-editor"] .cm-content')
  await page.keyboard.type('x')
  await page.waitForSelector('[data-testid="fv-tab-dirty"]')
  await page.click('[data-testid="search-replace-all"]')
  await page.waitForSelector('text=have unsaved edits')
  check('replace is refused while the file has unsaved edits', read('src/a.js').includes('quux') && asked.length === 0)
  await page.keyboard.press('Meta+z')
  await page.waitForSelector('[data-testid="fv-tab-dirty"]', { state: 'detached' })

  await page.click('[data-testid="search-replace-all"]')
  await page.waitForSelector('[data-testid="search-outcome"]')
  check('replace asks first, naming the counts', asked[0]?.startsWith('Replace 2 matches in 1 file?'), asked[0])
  check('the files are rewritten', read('src/a.js') === 'const zuum = 1\nlisten(zuum)\n' && read('src/b.js') === 'export const QUUX = 2\n')
  await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent.includes('listen(zuum)'))
  check('the open editor shows the new text', true)
  await summary('No matches')

  await page.fill('[data-testid="search-include"]', '')
  await page.fill(input, 'the q')
  await page.waitForSelector('[data-testid="search-file"][data-path="notes.md"]')
  await page.click('[data-testid="search-file"][data-path="notes.md"] [data-testid="search-dismiss"]')
  await summary('No matches')
  check('a file can be left out of the results', true)

  await page.click('[data-testid="rail-explorer"]')
  await page.click('[data-testid="rail-search"]')
  check('the search is still there after switching views', (await page.inputValue(input)) === 'the q')
} catch (e) {
  check('search flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'search')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
