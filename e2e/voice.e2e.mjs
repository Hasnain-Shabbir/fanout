// The chat's mic button, with a fake speech helper: words go into the draft and nothing is sent.
import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, seedConfig, waitTerm } from './harness.mjs'

const sb = makeSandbox('voice')
const helper = join(sb.root, 'fake-speech')
writeFileSync(
  helper,
  `#!/bin/sh
[ "$1" = --check ] && { echo '{"type":"ok"}'; exit 0; }
echo '{"type":"ready"}'
echo '{"type":"text","text":"add a test"}'
cat >/dev/null
echo '{"type":"text","text":"add a test for login"}'
echo '{"type":"done","text":"add a test for login"}'
`
)
chmodSync(helper, 0o755)
seedConfig(sb, {})
const { app, page, pid } = await launch(sb)
const input = '[data-testid="chat-input"]'
const mic = '[data-testid="chat-mic"]'
const draft = (text) => page.waitForFunction(([s, t]) => document.querySelector(s)?.value === t, [input, text], { timeout: 8000 })
try {
  await addProjectAndWorktree(page, app, sb, 'voice-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('[data-testid="new-chat"] >> nth=0')
  await page.waitForSelector(mic)

  await page.fill(input, 'Please')
  await page.click(mic)
  await draft('Please add a test')
  check('words appear after what was typed', true)
  check('the button shows that it is listening', (await page.getAttribute(mic, 'aria-pressed')) === 'true')
  await page.click(mic)
  await draft('Please add a test for login')
  check('the last words arrive after stopping', true)
  check('nothing is sent by itself', (await page.locator('[data-testid="chat-user"]').count()) === 0)

  await page.fill(input, '')
  await page.click(mic)
  await draft('add a test')
  await page.fill(input, 'typed instead')
  check('typing ends listening', (await page.getAttribute(mic, 'aria-pressed')) === 'false')
  await page.waitForTimeout(300)
  check('and what was typed stays', (await page.inputValue(input)) === 'typed instead')

  await page.fill(input, '')
  await page.click(mic)
  await draft('add a test')
  await page.click('.tab[data-kind="claude"]')
  await page.click('.tab[data-kind="chat"]')
  check('leaving the tab ends listening', (await page.getAttribute(mic, 'aria-pressed')) === 'false')
  check('the words heard so far stay', (await page.inputValue(input)) === 'add a test')
} catch (e) {
  check('the voice flow runs', false, e.message)
} finally {
  await closeApp(app, pid)
}
process.exit(failed() ? 1 : 0)
