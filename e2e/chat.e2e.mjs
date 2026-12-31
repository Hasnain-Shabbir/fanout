// The chat tab: the Agent SDK drives a fake claude (e2e/fake-chat.cjs) with the project's account.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, seedConfig, waitTerm } from './harness.mjs'

const sb = makeSandbox('chat')
seedConfig(sb, { settings: { claudeAccounts: [{ name: 'Personal', configDir: join(sb.root, 'claude-personal') }] } })
let { app, page, pid } = await launch(sb)
const view = '[data-testid="chat-view"]'
const send = async (text) => {
  await page.fill('[data-testid="chat-input"]', text)
  await page.press('[data-testid="chat-input"]', 'Enter')
}
const made = join(sb.root, 'repo-worktrees/chat-wt/chat-made.txt')
try {
  await addProjectAndWorktree(page, app, sb, 'chat-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.hover('.project-row')
  await page.click('[data-testid="project-more"]')
  await page.click('[data-testid="project-settings"]')
  await page.selectOption('[data-testid="project-account"]', 'Personal')
  await page.locator('[data-testid="project-setup"]').evaluate((f) => f.requestSubmit())
  await page.waitForSelector('[data-testid="project-setup"]', { state: 'detached' })

  await page.click('[data-testid="new-chat"] >> nth=0')
  await page.waitForSelector(view)
  check('the chat tab shows its account', (await page.textContent(`${view} [data-testid="account-badge"]`)) === 'Personal')

  await send('hi')
  await page.waitForSelector('[data-testid="chat-assistant"] strong')
  const reply = await page.textContent('[data-testid="chat-assistant"]')
  check('a reply arrives as markdown, from the project account', reply.includes('account-dir: claude-personal.'), reply)
  check('a streamed reply is shown once', (await page.locator('[data-testid="chat-assistant"]').count()) === 1)

  await send('make a file')
  await page.waitForSelector('[data-testid="chat-request"]')
  check('nothing is written before approval', !existsSync(made))
  check('the tab shows that Claude needs input', (await page.locator('.tab[data-kind="chat"] .st-needs-input, .tab[data-kind="chat"] [data-status="needs-input"]').count()) === 1)
  await page.click('[data-testid="chat-deny"]')
  await page.waitForSelector('[data-testid="chat-tool"][data-status="error"]')
  check('Deny keeps the file from being written', !existsSync(made))

  await page.waitForSelector('[data-testid="chat-working"]', { state: 'detached' })
  await send('make a file')
  await page.click('[data-testid="chat-allow"]')
  await page.waitForSelector('[data-testid="chat-tool"][data-status="done"]')
  check('Allow runs the tool', existsSync(made))
  check('each tool call keeps its own line', (await page.locator('[data-testid="chat-tool"]').count()) === 2)
  await page.waitForFunction(() => document.querySelector('[data-testid="git-summary"]')?.textContent.startsWith('1 changed'), null, { timeout: 8000 })
  check('the changed-file count updates when the turn ends', true)

  await page.click('.tab[data-kind="claude"]')
  await page.click('.tab[data-kind="chat"]')
  check('messages survive switching tabs', (await page.locator('[data-testid="chat-user"]').count()) === 3)

  const input = '[data-testid="chat-input"]'
  await send('take your time')
  await send('and this too')
  await page.waitForSelector('[data-testid="chat-pending"] >> text=Queued')
  check('a message sent mid-turn is shown as queued', (await page.textContent('[data-testid="chat-working"]')).includes('Claude is working… · '))
  await page.click('[data-testid="chat-stop"]')
  await page.waitForSelector('[data-testid="chat-working"]', { state: 'detached' })
  check('Stop ends the turn and drops the queued message', (await page.textContent('[data-testid="chat-pending"]')).startsWith('Not sent'))
  check('a stop is not shown as an error', (await page.locator('[data-testid="chat-notice"] >> text=Stopped.').count()) === 1 && (await page.locator('.chat-notice.error').count()) === 0)

  // A real PNG, made large enough that it has to be scaled down.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 3000
    c.height = 40
    c.getContext('2d').fillRect(0, 0, 100, 40)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.setInputFiles('[data-testid="chat-file"]', { name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.waitForSelector('[data-testid="chat-thumb"]')
  const viewer = '[data-testid="image-viewer"]'
  await page.click('[data-testid="chat-thumb"] .chat-zoom')
  const shown = () => page.locator(`${viewer} img`).evaluate((i) => i.getBoundingClientRect().width)
  const fitted = await shown()
  check('an unsent image opens fitted to the window', fitted > 200 && fitted <= (await page.evaluate(() => innerWidth)), String(fitted))
  await page.click(`${viewer} img`)
  check('a click on it shows the full size', (await shown()) === 2000)
  await page.keyboard.press('Escape')
  await page.waitForSelector(viewer, { state: 'detached' })
  check('Esc closes it and the image stays attached', (await page.locator('[data-testid="chat-thumb"]').count()) === 1)
  await page.press(input, 'Enter')
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="chat-assistant"]')].some((e) => e.textContent.includes('Got 1 image(s): image/png')))
  const width = await page.locator('[data-testid="chat-user"] img').evaluate((i) => i.naturalWidth)
  check('an image can be attached and sent without text, scaled down', width === 2000, String(width))

  await send('take your time')
  await page.waitForSelector('[data-testid="chat-stop"]')
  await page.click('[data-testid="chat-user"] .chat-zoom >> nth=0')
  await page.keyboard.press('Escape')
  await page.waitForSelector(viewer, { state: 'detached' })
  check('a sent image opens too, and Esc on it does not stop Claude', (await page.locator('[data-testid="chat-stop"]').count()) === 1)
  await page.click('[data-testid="chat-user"] .chat-zoom >> nth=0')
  await page.click('[data-testid="image-viewer-close"]')
  await page.waitForSelector(viewer, { state: 'detached' })
  check('the close button closes it', true)
  await page.click('[data-testid="chat-stop"]')
  await page.waitForSelector('[data-testid="chat-working"]', { state: 'detached' })

  await page.fill(input, '/')
  await page.waitForSelector('[data-testid="chat-menu"]')
  check('typing / lists the commands', (await page.locator('.chat-menu-row').count()) === 2)
  await page.fill(input, '/mo')
  await page.press(input, 'Enter')
  await page.waitForSelector('.chat-menu-row >> text=Opus')
  check('/model offers the models', (await page.inputValue(input)) === '/model ')
  await page.fill(input, '/cle')
  await page.press(input, 'Enter')
  await page.press(input, 'Enter')
  await page.waitForSelector('[data-testid="chat-notice"] >> text=Conversation cleared.')
  check('/clear empties the conversation', (await page.locator('[data-testid="chat-user"]').count()) === 0)

  await page.click('.tab[data-kind="chat"] .tab-x')
  await page.waitForSelector(view, { state: 'detached' })
  check('closing the tab removes the chat', true)

  // A session as Claude Code stores it, in the project account's folder.
  const past = '22222222-3333-4444-8555-666666666666'
  const cwd = realpathSync(join(sb.root, 'repo-worktrees/chat-wt'))
  const dir = join(sb.root, 'claude-personal/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  const entries = [
    { type: 'user', cwd, origin: { kind: 'human' }, message: { role: 'user', content: 'plan the parser' } },
    { type: 'assistant', cwd, message: { id: 'old_1', content: [{ type: 'text', text: 'Start with the **tokens**.' }] } },
    { type: 'assistant', cwd, message: { id: 'old_2', content: [{ type: 'tool_use', id: 'old_tool', name: 'Bash', input: { command: 'ls' } }] } },
    { type: 'user', cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'old_tool', content: 'parser.ts' }] } }
  ]
  writeFileSync(join(dir, `${past}.jsonl`), entries.map((e) => JSON.stringify(e)).join('\n') + '\n')

  await page.click('[data-testid="sessions-toggle"][data-wt="chat-wt"]')
  const row = `[data-session="${past}"]`
  await page.hover(row)
  await page.click(`${row} [data-testid="session-chat"]`)
  await page.waitForSelector('[data-testid="chat-assistant"] strong >> text=tokens')
  check('History reopens a past session with its messages', (await page.textContent('[data-testid="chat-user"]')) === 'plan the parser' && (await page.locator('[data-testid="chat-tool"][data-status="done"]').count()) === 1)
  await send('where were we')
  await page.waitForSelector(`[data-testid="chat-assistant"] >> text=Resumed ${past}.`)
  check('the next message continues that session', (await page.locator('[data-testid="chat-user"]').count()) === 2)

  await page.click('.tab[data-kind="claude"]')
  await page.hover(row)
  await page.click(`${row} [data-testid="session-chat"]`)
  await page.waitForSelector(view)
  check('a session that is already open is shown, not opened twice', (await page.locator('.tab[data-kind="chat"]').count()) === 1)

  await page.click('.tab[data-kind="chat"] .tab-x')
  await page.waitForSelector(view, { state: 'detached' })
  await page.click('[data-testid="new-chat"] >> nth=0')
  await page.click('[data-testid="chat-history"]')
  await page.click('[data-testid="chat-past"] >> text=plan the parser')
  await page.waitForSelector('[data-testid="chat-assistant"] >> text=Start with the')
  check('the chat view lists past chats too', (await page.locator('.tab[data-kind="chat"]').count()) === 2)

  while (await page.locator('.tab[data-kind="chat"]').count()) {
    const left = await page.locator('.tab[data-kind="chat"]').count()
    await page.click('.tab[data-kind="chat"] .tab-x >> nth=0')
    await page.waitForFunction((n) => document.querySelectorAll('.tab[data-kind="chat"]').length < n, left)
  }

  // "Always allow" is remembered for the project: in this chat, in a new one and after a restart, until removed.
  const ran = async (n) => page.waitForFunction((count) => document.querySelectorAll('[data-testid="chat-assistant"]').length >= count && !document.querySelector('[data-testid="chat-working"]'), n)
  await page.click('[data-testid="new-chat"] >> nth=0')
  await send('run the tests')
  const always = await page.textContent('[data-testid="chat-allow-always"]')
  check('the button says what it will allow', always === 'Always allow npm test …', always)
  await page.click('[data-testid="chat-allow-always"]')
  await ran(1)
  await send('run the tests')
  await ran(2)
  check('the same command is not asked again', (await page.locator('[data-testid="chat-request"]').count()) === 0)

  await closeApp(app, pid, 'chat')
  // This part is about the saved rules, so it starts from an empty screen (reopening tabs has its own test).
  const cfgFile = join(sb.data, 'config.json')
  const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'))
  writeFileSync(cfgFile, JSON.stringify({ ...cfg, settings: { ...cfg.settings, reopenOnLaunch: false } }))
  ;({ app, page, pid } = await launch(sb))
  await page.click('text=chat-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  await page.click('[data-testid="new-chat"] >> nth=0')
  await send('run the tests')
  await ran(1)
  check('nor after quitting and opening a new chat', (await page.locator('[data-testid="chat-request"]').count()) === 0)
  const saved = await page.textContent('[data-testid="chat-assistant"]')
  check('a new chat is given the saved rules', saved.includes('Bash(npm test *)'), saved)

  await page.hover('.project-row')
  await page.click('[data-testid="project-more"]')
  await page.click('[data-testid="project-settings"]')
  await page.waitForSelector('[data-testid="chat-allow-row"]')
  check('project settings list what is allowed', (await page.locator('[data-testid="chat-allow-row"]').count()) === 2)
  while (await page.locator('[data-testid="chat-allow-row"] button').count()) {
    const left = await page.locator('[data-testid="chat-allow-row"]').count()
    await page.click('[data-testid="chat-allow-row"] button >> nth=0')
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid="chat-allow-row"]').length < n, left)
  }
  await page.locator('[data-testid="project-setup"]').evaluate((f) => f.requestSubmit())
  await send('run the tests')
  await page.waitForSelector('[data-testid="chat-request"]')
  check('after removing it, Claude asks again', true)
} catch (e) {
  check('chat flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'chat')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
