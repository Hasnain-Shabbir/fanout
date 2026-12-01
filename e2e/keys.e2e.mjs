// Key bindings: rebind an app shortcut live, refuse duplicates, and terminal keys (default Cmd+Backspace, plus a custom one).
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, openShellTab, sleep, termText, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('keys')
const { app, page, pid } = await launch(sb)
const switcherOpen = () => page.locator('[data-testid="switcher"]').count().then((n) => n > 0)
try {
  await addProjectAndWorktree(page, app, sb, 'keys-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)

  // 1. Duplicate binding is refused with a clear message.
  await page.click('[data-testid="open-settings"]')
  await page.click('[data-testid="key-quick-switch"]')
  await page.keyboard.press('Meta+T') // already "New shell tab"
  await page.waitForSelector('[data-testid="keybindings-error"]')
  const msg = await page.textContent('[data-testid="keybindings-error"]')
  check('a duplicate shortcut is refused and names both actions', /Cmd\+T/.test(msg) && /Quick switcher/.test(msg) && /New shell tab/.test(msg), msg)
  check('Save is disabled while a binding is invalid', await page.isDisabled('[data-testid="settings-save"]'))
  check('recording a shortcut did not trigger the action (no new tab)', (await page.locator('.tab.shell').count()) === 0)

  // 2. Rebind Quick switcher to Cmd+Y and add a custom terminal key.
  await page.keyboard.press('Meta+Y')
  await page.waitForFunction(() => document.querySelector('[data-testid="key-quick-switch"]')?.value === 'Cmd+Y')
  const keys = await page.inputValue('[data-testid="set-terminalKeys"]')
  await page.fill('[data-testid="set-terminalKeys"]', keys + '\nCtrl+Alt+Q = hello-key')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await page.waitForSelector('[data-testid="settings-dialog"]', { state: 'detached' })
  await openShellTab(page)
  await page.keyboard.press('Meta+P')
  await sleep(300)
  check('the old shortcut (Cmd+P) no longer opens the switcher', !(await switcherOpen()))
  await page.keyboard.press('Meta+Y')
  await sleep(300)
  check('the new shortcut (Cmd+Y) opens the switcher', await switcherOpen())
  await page.keyboard.press('Escape')
  await sleep(300)

  // 3. Terminal keys.
  await page.locator('.term[data-focused="true"] textarea').focus()
  await typeInTerm(page, 'abcdef')
  await page.keyboard.press('Meta+Backspace')
  await typeInTerm(page, 'echo X1\n')
  await waitTerm(page, /\nX1\s/)
  check('Cmd+Backspace deletes the typed line (default terminal key)', !/abcdefecho/.test(await termText(page)))
  await page.keyboard.press('Control+Alt+q')
  await waitTerm(page, /hello-key/)
  check('a custom terminal key types its text', true)
} catch (e) {
  check('keys flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'keys')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
