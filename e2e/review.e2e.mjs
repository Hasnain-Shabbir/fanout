// Focused review: covers the window, lists risky files first, keeps marks until a file changes, and kills nothing.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, ptyChildren, settledPtyCount, waitTerm } from './harness.mjs'

const sb = makeSandbox('review')
let { app, page, pid } = await launch(sb)
const file = (p) => `[data-testid="review-file-${p}"]`
const open = async () => {
  await page.click('[data-testid="open-review"]')
  await page.waitForSelector('[data-testid="review"]')
}
try {
  await addProjectAndWorktree(page, app, sb, 'review-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/review-wt')
  mkdirSync(join(wt, 'models'), { recursive: true })
  writeFileSync(join(wt, 'models/cart.py'), 'class Cart: pass\n')
  writeFileSync(join(wt, 'package.json'), '{}\n')
  writeFileSync(join(wt, 'notes.md'), 'notes\n')
  const procs = ptyChildren(pid).length

  await open()
  await page.waitForSelector(file('notes.md'))
  const order = await page.locator('.review-files section button').evaluateAll((b) => b.map((x) => x.title))
  check('risky files come first, docs last', order.join() === 'package.json,models/cart.py,notes.md', order.join())
  const covers = await page.evaluate(() => !!document.elementFromPoint(20, window.innerHeight / 2)?.closest('[data-testid="review"]'))
  check('the review covers the sidebar', covers)

  await page.keyboard.press('j')
  await page.waitForFunction(() => document.querySelector('[data-testid="review-lines"]')?.textContent?.includes('class Cart'))
  check('J moves to the next file and shows its diff', true)
  await page.keyboard.press('m')
  await page.waitForSelector(`${file('models/cart.py')}[data-reviewed="true"]`)
  check('M marks the file', /1 of 3 reviewed/.test(await page.textContent('[data-testid="review-progress"]')))

  await page.keyboard.press('Meta+w')
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-testid="review"]', { state: 'detached' })
  check('Esc leaves, and ⌘W did nothing to the hidden tabs', (await page.locator('.tab').count()) === 1)
  check('no terminal was started or killed', (await settledPtyCount(pid, procs)) === procs)

  await closeApp(app, pid)
  ;({ app, page, pid } = await launch(sb))
  await page.click('.sidebar >> text=review-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await open()
  await page.waitForSelector(`${file('models/cart.py')}[data-reviewed="true"]`)
  check('the mark survives a restart', true)

  writeFileSync(join(wt, 'models/cart.py'), 'class Cart: total = 0\n')
  await page.click('[data-testid="review-mode-changes"]')
  await page.waitForSelector(`${file('models/cart.py')}[data-reviewed="false"]`)
  check('a changed file loses its mark', true)

  // The fake claude answers with one flow that also names a file that did not change.
  writeFileSync(join(wt, '.env.local'), 'TOKEN=do-not-send\n')
  const stepOf = (path) => ({ path, title: `About ${path}`, what: 'w', input: 'in', output: 'out' })
  writeFileSync(join(sb.root, 'flows.json'), JSON.stringify({ is_error: false, structured_output: { flows: [{ title: 'Add to cart', steps: [stepOf('models/cart.py'), stepOf('made/up.py'), stepOf('package.json')] }] }, modelUsage: { m: { inputTokens: 7000, outputTokens: 400 } } }) + '\n')
  await page.click('[data-testid="review-by-flow"]')
  await page.click('[data-testid="flow-build"]')
  await page.waitForSelector('[data-testid="flow-step-models/cart.py"]')
  const steps = () => page.locator('.flow-steps button').evaluateAll((b) => b.map((x) => x.dataset.testid.replace('flow-step-', '')))
  check('only changed files become steps, in Claude\'s order', (await steps()).join() === 'models/cart.py,package.json', (await steps()).join())
  check('a new grouping opens at its first step', (await page.getAttribute('.flow-steps button.sel', 'data-testid')) === 'flow-step-models/cart.py')
  check('the step says what it does', (await page.textContent('[data-testid="flow-step-head"]')).includes('About models/cart.py'))
  check('the token cost is shown', (await page.textContent('[data-testid="flow-cost"]')).includes('7k tokens'))
  const sent = readFileSync(join(sb.root, 'flow-prompt.log'), 'utf8')
  check('diffs are sent, secrets by name only', sent.includes('class Cart') && sent.includes('.env.local') && !sent.includes('do-not-send'), sent.slice(0, 300))
  await page.click('[data-testid="flow-rest"]')
  check('files in no flow are all listed', (await steps()).includes('notes.md') && (await steps()).includes('.env.local'), (await steps()).join())

  writeFileSync(join(wt, 'models/cart.py'), 'class Cart: total = 1\n')
  await page.click('[data-testid="review-by-file"]')
  await page.click('[data-testid="review-mode-branch"]')
  await page.click('[data-testid="review-mode-changes"]')
  await page.click('[data-testid="review-by-flow"]')
  await page.waitForFunction(() => document.querySelector('[data-testid="flow-cost"]')?.textContent?.includes('code changed'))
  check('flows from before a change say so', true)
} catch (e) {
  check(`unexpected error: ${e.message}`, false)
} finally {
  await closeApp(app, pid)
}
process.exit(failed() ? 1 : 0)
