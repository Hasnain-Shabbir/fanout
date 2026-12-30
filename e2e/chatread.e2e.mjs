// Reading a chat reply: rendered markdown, copy buttons and following the newest message.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, seedConfig, waitTerm } from './harness.mjs'

const sb = makeSandbox('chatread')
seedConfig(sb, {})
const { app, page, pid } = await launch(sb)
const reply = '[data-testid="chat-assistant"]'
const fromBottom = () => page.locator('.chat-log').evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight))
const atBottom = () => page.waitForFunction(() => { const el = document.querySelector('.chat-log'); return el.scrollHeight - el.scrollTop - el.clientHeight < 2 }, null, { timeout: 5000 })
const send = async (text) => {
  await page.fill('[data-testid="chat-input"]', text)
  await page.press('[data-testid="chat-input"]', 'Enter')
}
try {
  await addProjectAndWorktree(page, app, sb, 'read-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('[data-testid="new-chat"] >> nth=0')
  // The real clipboard is the developer's own: record instead.
  await page.evaluate(() => {
    window.copied = []
    navigator.clipboard.writeText = async (text) => void window.copied.push(text)
  })

  await send('show code')
  await page.waitForSelector(`${reply} .md-code`)
  await atBottom()
  check('a long reply is followed to its end', true)
  check('headings, tables and code are rendered', (await page.locator(`${reply} h2, ${reply} table, ${reply} .md-code`).count()) === 3)
  check('code is coloured', (await page.locator(`${reply} .md-code .tk-kw`).count()) > 0)

  await page.click(`${reply} .md-code .copy-btn`)
  await page.hover(reply)
  await page.click(`${reply} .chat-reply > .copy-btn`)
  const copied = await page.evaluate(() => window.copied)
  check('a code block copies only its code', copied[0] === 'const answer: number = 42', JSON.stringify(copied[0]))
  check('a reply copies as markdown', copied[1]?.startsWith('## The fix') && copied[1].includes('```ts'))

  await page.locator('.chat-log').evaluate((el) => el.scrollTo({ top: 0 }))
  await page.waitForTimeout(200)
  await page.locator(`${reply} .md`).first().evaluate((el) => el.append(document.createElement('br')))
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  check('scrolling up is respected', (await fromBottom()) > 100)

  await send('show code')
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 2, reply)
  await atBottom()
  check('sending goes back to the bottom', true)
} catch (e) {
  check('the reading flow runs', false, e.message)
} finally {
  await closeApp(app, pid)
}
process.exit(failed() ? 1 : 0)
