// Editing comforts: brackets, comments, several cursors, go to line, word wrap, Ruby colours, auto save.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('editor')
const { app, page, pid } = await launch(sb)
const content = '[data-testid="code-editor"] .cm-content'
const until = async (test) => {
  for (let i = 0; i < 100 && !test(); i++) await sleep(100)
  return test()
}
try {
  await addProjectAndWorktree(page, app, sb, 'edit-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/edit-wt')
  const read = () => readFileSync(join(wt, 'a.rb'), 'utf8')
  writeFileSync(join(wt, 'a.rb'), `def total\n  price\n  price\nend\n# ${'long '.repeat(80)}\n`)

  await page.click('[data-testid="open-files"]')
  await page.click('[data-testid="fv-file"][data-path="a.rb"]')
  await page.waitForSelector(content)
  const lines = () => page.locator(`${content} .cm-line`).allTextContents()
  const toLine = async (n) => {
    await page.click(content)
    await page.keyboard.press('Control+g')
    await page.keyboard.type(String(n))
    await page.keyboard.press('Enter')
  }
  check('Ruby is coloured', (await page.locator(`${content} .cm-line >> nth=0`).locator('span').count()) > 0)

  await toLine(2)
  await page.keyboard.press('End')
  check('⌃G goes to a line', (await page.textContent('.cm-activeLine')) === '  price')

  await page.keyboard.type(' * (')
  check('a bracket closes itself', (await lines())[1] === '  price * ()')
  await page.keyboard.press('Meta+z')

  await page.keyboard.press('Meta+/')
  check('⌘/ comments the line', (await lines())[1].trim().startsWith('#'), (await lines())[1])
  await page.keyboard.press('Meta+/')
  check('⌘/ again uncomments it', (await lines())[1].trim().startsWith('price'))

  await toLine(2)
  await page.keyboard.press('End')
  for (let i = 0; i < 'price'.length; i++) await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('Meta+d')
  await page.keyboard.type('cost')
  check('⌘D adds the next occurrence and both change', (await lines()).slice(1, 3).join('|') === '  cost|  cost', (await lines()).slice(1, 3).join('|'))

  await page.click(`${content} .cm-line >> nth=1`)
  await page.keyboard.press('End')
  await page.click(`${content} .cm-line >> nth=2`, { modifiers: ['Alt'], position: { x: 200, y: 5 } })
  await page.keyboard.type('!')
  check('⌥-click adds a second cursor', (await lines()).slice(1, 3).join('|') === '  cost!|  cost!', (await lines()).slice(1, 3).join('|'))
  await page.keyboard.press('Meta+z')

  await page.keyboard.press('Meta+s')
  check('saved by hand', await until(() => read().includes('  cost\n  cost\n')))

  const width = () => page.locator('.cm-scroller').evaluate((e) => e.scrollWidth - e.clientWidth)
  check('a long line overflows by default', (await width()) > 100)
  await page.click('[data-testid="fv-wrap"]')
  await page.waitForSelector('.cm-lineWrapping')
  check('the wrap button wraps it', (await width()) <= 1)
  await page.click(content)
  await page.keyboard.press('Alt+z')
  await page.waitForSelector('.cm-lineWrapping', { state: 'detached' })
  check('⌥Z turns wrap off again', true)

  await toLine(1)
  await page.keyboard.press('End')
  await page.keyboard.type(' # sum')
  await sleep(1500)
  check('nothing is saved by itself by default', !read().includes('# sum'))
  await page.click('[data-testid="fv-autosave"]')
  check('auto save writes the edit', await until(() => read().startsWith('def total # sum\n')))
  await page.waitForSelector('[data-testid="fv-tab-dirty"]', { state: 'detached' })

  // A file a session rewrote while there are unsaved edits must keep the session's text.
  await page.click(content)
  await page.keyboard.type('x')
  writeFileSync(join(wt, 'a.rb'), 'theirs\n')
  await page.waitForSelector('[data-testid="fv-conflict"]')
  await sleep(1500)
  check('auto save never overwrites a file that changed on disk', read() === 'theirs\n')

  writeFileSync(join(wt, 'notes.md'), '# Title\n\n- one\n')
  await page.click('[data-testid="open-files"]')
  await page.click('[data-testid="fv-file"][data-path="notes.md"]')
  await page.click('[data-testid="fv-preview"]')
  await page.waitForSelector('[data-testid="fv-markdown"] h1')
  check('Preview shows markdown formatted', (await page.locator('[data-testid="fv-markdown"] li').count()) === 1)
  await page.keyboard.press('Meta+Shift+v')
  await page.waitForSelector('[data-testid="fv-markdown"]', { state: 'detached' })
  check('⇧⌘V goes back to the text', true)
} catch (e) {
  check('editor flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'editor')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
