// Quit and launch again: tabs, splits and the Claude conversation come back.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, openShellTab, ptyChildren, settledPtyCount, sleep, termText, waitTerm } from './harness.mjs'

const sb = makeSandbox('reopen')
let { app, page, pid } = await launch(sb)
const kinds = () => page.locator('.tab').evaluateAll((t) => t.map((x) => x.dataset.kind).sort().join())
const panes = () => page.locator('[data-testid="pane-head"]').count()
const saved = () => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8')).lastSession
try {
  await addProjectAndWorktree(page, app, sb, 'reopen-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await openShellTab(page)
  await page.click('[data-testid="split-right"]')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)
  await page.click('[data-testid="open-diff"] >> nth=1')
  await page.click('[data-testid="new-chat"] >> nth=0')
  await page.fill('[data-testid="chat-input"]', 'remember me')
  await page.press('[data-testid="chat-input"]', 'Enter')
  await page.waitForSelector('[data-testid="chat-assistant"]')
  await sleep(1500)
  const before = { kinds: await kinds(), panes: await panes() }
  await closeApp(app, pid)
  check('the screen is saved', Object.values(saved()?.screens ?? {}).some((s) => s.tabs.length >= 3), JSON.stringify(saved()))

  // Claude only writes a session once something was said; give the saved one its file, as the real CLI would have.
  const wt = join(sb.root, 'repo-worktrees/reopen-wt')
  const tabs = Object.values(saved().screens).flatMap((s) => s.tabs)
  const id = tabs.find((t) => t.kind === 'claude').sessionId
  const chatId = tabs.find((t) => t.kind === 'chat').sessionId
  const dir = join(sb.sessions, wt.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${id}.jsonl`), JSON.stringify({ type: 'user', message: { role: 'user', content: 'hi' }, cwd: wt, sessionId: id, timestamp: new Date().toISOString() }) + '\n')
  if (chatId) writeFileSync(join(dir, `${chatId}.jsonl`), JSON.stringify({ type: 'user', message: { role: 'user', content: 'remember me' }, cwd: wt, sessionId: chatId, timestamp: new Date().toISOString() }) + '\n')

  ;({ app, page, pid } = await launch(sb))
  await page.waitForFunction((n) => document.querySelectorAll('.tab').length === n, before.kinds.split(',').length)
  check('the same tabs return', (await kinds()) === before.kinds, `${before.kinds} -> ${await kinds()}`)
  check('the split returns', (await panes()) === before.panes)
  const claudes = () => ptyChildren(pid).filter((c) => /claude/.test(c.cmd)).length
  // The shell starts at launch; both Claude tabs (the split added one) are behind other tabs, so they wait.
  const waiting = () => page.locator('.tab.waiting[data-kind="claude"]').count()
  await settledPtyCount(pid, 1)
  check('hidden Claude tabs start no session', claudes() === 0 && (await waiting()) === 2, `${await waiting()} waiting, ${JSON.stringify(ptyChildren(pid))}`)
  await page.click('.tab[data-kind="claude"]')
  await sleep(1500)
  const text = (await termText(page)).replace(/\n/g, '')
  check('opening one starts only that session', (await waiting()) === 1 && claudes() === 1, `${await waiting()} waiting, ${claudes()} running`)
  check('the Claude tab resumes its conversation', text.includes(`--resume ${id}`), text.slice(0, 200))

  check('the chat keeps its conversation id', !!chatId)
  await page.click('.tab[data-kind="chat"]')
  await page.waitForSelector('[data-testid="chat-input"]:visible')
  await page.waitForSelector('[data-testid="chat-view"] >> text=remember me').catch(() => {})
  check('the chat returns with its messages', (await page.textContent('[data-testid="chat-view"]')).includes('remember me'))

  await page.evaluate(() => location.reload())
  await page.waitForSelector('.sidebar')
  await sleep(1500)
  check('a reloaded window does not start the sessions twice', (await page.locator('.tab').count()) === 0)
} catch (e) {
  check(`unexpected error: ${e.message}`, false)
} finally {
  await closeApp(app, pid)
}
process.exit(failed() ? 1 : 0)
