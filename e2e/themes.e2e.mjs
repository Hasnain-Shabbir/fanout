// App themes: picking one restyles the whole app (CSS variables), the diff/code colours and, unless overridden, the terminal; it persists and can be switched back.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('themes')
const { app, page, pid } = await launch(sb)
const v = (name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name)
const termBg = () => page.evaluate(() => getComputedStyle(document.querySelector('.term[data-visible="true"]')).backgroundColor)
const bodyBg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
const pick = async (id, terminal) => {
  await page.click('[data-testid="open-settings"]')
  await page.selectOption('[data-testid="set-appTheme"]', id)
  if (terminal) await page.selectOption('[data-testid="set-terminalTheme"]', terminal)
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await sleep(400)
}
try {
  await addProjectAndWorktree(page, app, sb, 'theme-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  check('default is Midnight', (await bodyBg()) === 'rgb(11, 14, 20)' && (await termBg()) === 'rgb(11, 14, 20)', `${await bodyBg()} / ${await termBg()}`)

  await pick('monokai')
  check('Monokai restyles the app', (await bodyBg()) === 'rgb(39, 40, 34)' && (await v('--tk-kw')) === '#f92672', `${await bodyBg()} ${await v('--tk-kw')}`)
  check('the terminal follows the app theme by default', (await termBg()) === 'rgb(39, 40, 34)', await termBg())

  await pick('solarized-dark')
  check('Solarized Dark applies live', (await bodyBg()) === 'rgb(0, 43, 54)' && (await termBg()) === 'rgb(0, 43, 54)', `${await bodyBg()} / ${await termBg()}`)

  await pick('one-dark', 'contrast')
  check('an explicit terminal theme overrides the app theme', (await bodyBg()) === 'rgb(40, 44, 52)' && (await termBg()) === 'rgb(0, 0, 0)', `${await bodyBg()} / ${await termBg()}`)

  const saved = await page.evaluate(async () => (await window.api.getConfig()).config.settings)
  check('the choice is saved', saved.appTheme === 'one-dark' && saved.terminalTheme === 'contrast', JSON.stringify([saved.appTheme, saved.terminalTheme]))

  await pick('midnight', 'midnight')
  check('switching back restores every colour', (await bodyBg()) === 'rgb(11, 14, 20)' && (await v('--tk-kw')) === '#569cd6' && (await termBg()) === 'rgb(11, 14, 20)', `${await bodyBg()} ${await v('--tk-kw')} ${await termBg()}`)

  const refused = await page.evaluate(async () => {
    try {
      await window.api.saveSettings({ appTheme: 'neon' })
      return 'saved'
    } catch (e) {
      return String(e.message ?? e)
    }
  })
  check('main refuses an unknown theme', /Unknown theme/.test(refused), refused)
} catch (e) {
  check('themes flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'themes')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
