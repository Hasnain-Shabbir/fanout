// Explorer file operations: new file/folder, rename, drag to move, duplicate, move to Trash, copy path, reveal; open drafts follow.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('fileops')
const { app, page, pid } = await launch(sb)
const file = (p) => `[data-testid="fv-file"][data-path="${p}"]`
const dir = (p) => `[data-testid="fv-folder"][data-path="${p}"]`
const tab = (p) => `[data-testid="fv-tab"][data-path="${p}"]`
const menu = async (selector, item) => {
  await page.click(selector, { button: 'right' })
  await page.click(`[data-testid="${item}"]`)
}
const type = async (name) => {
  await page.fill('[data-testid="fv-name-input"]', name)
  await page.press('[data-testid="fv-name-input"]', 'Enter')
}
const until = async (test) => {
  for (let i = 0; i < 100 && !test(); i++) await sleep(100)
  return test()
}
try {
  await addProjectAndWorktree(page, app, sb, 'ops-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/ops-wt')
  const bin = join(sb.root, 'trash')
  mkdirSync(bin)
  // The real Trash and Finder are the user's: stand in for both.
  await app.evaluate(({ shell }, to) => {
    const fs = process.getBuiltinModule('node:fs')
    shell.trashItem = async (p) => fs.renameSync(p, `${to}/${p.split('/').pop()}`)
    shell.showItemInFolder = (p) => fs.appendFileSync(`${to}/revealed.log`, `${p}\n`)
  }, bin)
  page.on('dialog', (d) => void d.accept())

  await page.click('[data-testid="open-files"]')
  await page.waitForSelector('[data-testid="fv-explorer"] [data-testid="fv-folder"]')

  await page.click('[data-testid="fv-new-folder"]')
  await type('notes')
  await page.waitForSelector(dir('notes'))
  check('New folder makes a folder that shows while still empty', existsSync(join(wt, 'notes')))

  await menu(dir('notes'), 'fm-new-file')
  await type('todo.md')
  await page.waitForSelector(tab('notes/todo.md'))
  check('New file creates it inside the folder and opens it', existsSync(join(wt, 'notes/todo.md')))

  await menu(dir('notes'), 'fm-new-file')
  await type('todo.md')
  await page.waitForSelector('text=already exists')
  check('New file never overwrites', true)

  await page.click('[data-testid="code-editor"] .cm-content')
  await page.keyboard.type('draft text')
  await page.waitForSelector('[data-testid="fv-tab-dirty"]')
  await menu(file('notes/todo.md'), 'fm-rename')
  await type('plan.md')
  await page.waitForSelector(tab('notes/plan.md'))
  check('Rename moves the file', existsSync(join(wt, 'notes/plan.md')) && !existsSync(join(wt, 'notes/todo.md')))
  check('the open tab and its unsaved text follow the rename', (await page.textContent('[data-testid="code-editor"] .cm-content')).includes('draft text') && (await page.locator('[data-testid="fv-tab-dirty"]').count()) === 1)

  await page.dragAndDrop(dir('notes'), dir('src'))
  await page.waitForSelector(tab('src/notes/plan.md'))
  check('dragging a folder moves it, and the tab follows', existsSync(join(wt, 'src/notes/plan.md')) && !existsSync(join(wt, 'notes')))
  await page.click('[data-testid="fv-save"]')
  check('saving after the move writes to the new place', await until(() => readFileSync(join(wt, 'src/notes/plan.md'), 'utf8') === 'draft text'))

  await page.waitForSelector(file('src/notes/plan.md'))
  await menu(file('src/notes/plan.md'), 'fm-duplicate')
  await page.waitForSelector(file('src/notes/plan copy.md'))
  check('Duplicate copies beside the original', readFileSync(join(wt, 'src/notes/plan copy.md'), 'utf8') === 'draft text')

  const before = await app.evaluate(({ clipboard }) => clipboard.readText())
  await menu(file('src/notes/plan.md'), 'fm-copy-rel')
  await sleep(300)
  const rel = await app.evaluate(({ clipboard }) => clipboard.readText())
  await menu(file('src/notes/plan.md'), 'fm-copy-path')
  await sleep(300)
  const full = await app.evaluate(({ clipboard }) => clipboard.readText())
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), before)
  check('Copy path and relative path', rel === 'src/notes/plan.md' && full.endsWith('/ops-wt/src/notes/plan.md'), `${rel} | ${full}`)

  await menu(file('src/notes/plan.md'), 'fm-reveal')
  check('Reveal in Finder asks for that file', await until(() => existsSync(join(bin, 'revealed.log')) && readFileSync(join(bin, 'revealed.log'), 'utf8').includes('src/notes/plan.md')))

  await page.click('[data-testid="code-editor"] .cm-content')
  await page.keyboard.press('Meta+ArrowDown')
  await page.keyboard.type(' unsaved')
  await menu(dir('src/notes'), 'fm-trash')
  await page.waitForSelector('[data-testid="fv-gone"]')
  check('Move to Trash removes the folder', !existsSync(join(wt, 'src/notes')) && existsSync(join(bin, 'notes/plan.md')))
  check('a tab with unsaved edits stays open', (await page.locator(tab('src/notes/plan.md')).count()) === 1)
  await page.click('[data-testid="fv-restore"]')
  await page.waitForSelector('[data-testid="fv-gone"]', { state: 'detached' })
  check('"Save it again" writes the unsaved text back', readFileSync(join(wt, 'src/notes/plan.md'), 'utf8') === 'draft text unsaved')

  await menu(file('src/notes/plan.md'), 'fm-trash')
  await page.waitForSelector(tab('src/notes/plan.md'), { state: 'detached' })
  check('deleting a saved file closes its tab', !existsSync(join(wt, 'src/notes/plan.md')))
} catch (e) {
  check('file operations flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'fileops')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
