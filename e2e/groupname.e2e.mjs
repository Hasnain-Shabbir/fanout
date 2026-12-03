// New groups start with a generated adjective-noun name; the shuffle button suggests another; typing your own still works.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox } from './harness.mjs'

const sb = makeSandbox('groupname')
const { app, page, pid } = await launch(sb)
const NAME = /^[a-z]+-[a-z]+$/
try {
  await addProjectAndWorktree(page, app, sb, 'gn-wt')
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-name-input"]')
  const first = await page.inputValue('[data-testid="group-name-input"]')
  check('the name is pre-filled with an adjective-noun name', NAME.test(first), first)

  let changed = false
  for (let i = 0; i < 8 && !changed; i++) {
    await page.click('[data-testid="group-name-shuffle"]')
    changed = (await page.inputValue('[data-testid="group-name-input"]')) !== first
  }
  const second = await page.inputValue('[data-testid="group-name-input"]')
  check('Shuffle suggests another valid name', changed && NAME.test(second), second)

  await page.fill('[data-testid="group-name-input"]', 'F01 Auth')
  check('you can still type your own name', (await page.inputValue('[data-testid="group-name-input"]')) === 'F01 Auth')
} catch (e) {
  check('group name flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'groupname')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
