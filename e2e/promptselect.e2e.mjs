// Selecting text in Claude's prompt: ⌥⇧←/→, ⌘⇧←/→, ⌘A, then Backspace / typing / ⌘X act on the selection through Claude's own keys.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, termText, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('promptselect')
const { app, page, pid } = await launch(sb)
let runs = 0
/** Start the fake prompt, type `text`, run `actions`, press Enter and return what the prompt received. */
const run = async (text, actions) => {
  runs++
  await typeInTerm(page, 'prompt\n')
  await waitTerm(page, new RegExp(`❯ ?\\s*$`, 'm'))
  await sleep(300)
  await page.keyboard.type(text)
  await sleep(400)
  await actions()
  await sleep(300)
  await page.keyboard.press('Enter')
  const t = await waitTerm(page, new RegExp(`(PROMPT-RESULT:[^|]*\\|[\\s\\S]*){${runs}}`))
  const all = [...t.matchAll(/PROMPT-RESULT:([^|]*)\|/g)]
  return all[all.length - 1][1]
}
const press = async (k, n = 1) => {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(k)
    await sleep(120)
  }
}
try {
  await addProjectAndWorktree(page, app, sb, 'ps-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)

  check('no selection: Backspace still deletes one character', (await run('hello big world', () => press('Backspace'))) === 'hello big worl')
  check('⌥⇧← selects the last word, Backspace removes it', (await run('hello big world', async () => { await press('Alt+Shift+ArrowLeft'); await press('Backspace') })) === 'hello big ')
  check('⌥⇧← twice selects two words', (await run('hello big world', async () => { await press('Alt+Shift+ArrowLeft', 2); await press('Backspace') })) === 'hello ')
  check('⌘⇧← selects to the line start; typing replaces it', (await run('hello big world', async () => { await press('Meta+Shift+ArrowLeft'); await page.keyboard.type('X') })) === 'X')
  check('⌘A selects the whole prompt; Backspace clears it', (await run('hello big world', async () => { await press('Meta+A'); await press('Backspace') })) === '')
  check('⌥⇧→ and ⌘⇧→ select forwards from the cursor', (await run('hello big world', async () => { await press('ArrowLeft', 5); await press('Meta+Shift+ArrowRight'); await press('Backspace') })) === 'hello big ')
  check('selecting in the middle then ⌥⇧→ removes the next word', (await run('one two three', async () => { await press('ArrowLeft', 9); await press('Alt+Shift+ArrowRight'); await press('Backspace') })) === 'one  three')
  check('an arrow key ends the selection and works as before', (await run('abc def', async () => { await press('Alt+Shift+ArrowLeft'); await press('ArrowLeft'); await press('Backspace') })) === 'abc df')
  check('⌘X cuts the selection', (await run('hello big world', async () => { await press('Alt+Shift+ArrowLeft'); await press('Meta+X') })) === 'hello big ')
  check('typing a letter over a selection replaces it', (await run('hello big world', async () => { await press('Alt+Shift+ArrowLeft'); await page.keyboard.type('Z') })) === 'hello big Z')
  check('the terminal never printed the selection keys as text', !/\[1;\d?[DC]/.test(await termText(page)))
} catch (e) {
  check('prompt selection flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'promptselect')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
