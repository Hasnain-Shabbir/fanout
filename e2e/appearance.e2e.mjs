// Terminal appearance settings apply live: theme background, line height, reading width (xterm AND pty columns follow the cap, text is centred), minimum contrast and the Reading theme; bad font input is refused.
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('appearance')
const { app, page, pid } = await launch(sb)
const rowH = () => page.evaluate(() => document.querySelector('.term[data-visible="true"] .xterm-rows > div')?.getBoundingClientRect().height ?? 0)
// Asks the fake claude for the real pty size (`stty size` -> "SIZE rows cols") and returns the columns from the newest answer.
let sizeCalls = 0
const ptyCols = async () => {
  sizeCalls++
  await typeInTerm(page, 'size')
  await page.keyboard.press('Enter')
  const re = new RegExp(`(?:SIZE \\d+ \\d+[\\s\\S]*){${sizeCalls}}`)
  await waitTerm(page, re)
  const all = [...(await page.evaluate(() => document.querySelector('.term[data-visible="true"] .xterm-rows')?.innerText ?? '')).matchAll(/SIZE (\d+) (\d+)/g)]
  return Number(all[all.length - 1]?.[2] ?? 0)
}
const closeSettings = () => page.click('[data-testid="settings-dialog"] button:has-text("Close")')
const screenBox = () => page.evaluate(() => {
  const s = document.querySelector('.term[data-visible="true"] .xterm-screen').getBoundingClientRect()
  const t = document.querySelector('.term[data-visible="true"]').getBoundingClientRect()
  return { left: s.left - t.left, right: t.right - s.right, width: s.width, tile: t.width }
})
const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('.term[data-visible="true"]')).backgroundColor)
try {
  await addProjectAndWorktree(page, app, sb, 'look')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const h0 = await rowH()
  check('no black frame: the scroll area and padding use the terminal background', await page.evaluate(() => { const t = getComputedStyle(document.querySelector('.term[data-visible="true"]')).backgroundColor; return ['.xterm', '.xterm-viewport'].every((q) => getComputedStyle(document.querySelector(`.term[data-visible="true"] ${q}`)).backgroundColor === t) }))
  const cols0 = await ptyCols()
  check('without a cap the pty uses the full tile width', cols0 > 100, String(cols0))
  await page.click('[data-testid="open-settings"]')
  await page.fill('[data-testid="set-lineHeightPct"]', '140')
  await page.selectOption('[data-testid="set-terminalTheme"]', 'contrast')
  await page.fill('[data-testid="set-readingWidthCols"]', '80')
  await page.fill('[data-testid="set-minimumContrastRatio"]', '4.5')
  await page.fill('[data-testid="set-fontFamily"]', 'x;} body{display:none')
  check('a CSS-looking font value disables Save', await page.isDisabled('[data-testid="settings-save"]'))
  await page.fill('[data-testid="set-fontFamily"]', 'Menlo, monospace')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await sleep(500)
  await closeSettings()
  check('theme applies live (high contrast = black background)', (await bg()) === 'rgb(0, 0, 0)', await bg())
  const h1 = await rowH()
  check('line height applies live (rows get taller)', h1 > h0 * 1.25, `${h0} -> ${h1}`)
  const cols1 = await ptyCols()
  check('reading width caps the pty columns live', cols1 === 80, String(cols1))
  const box = await screenBox()
  check('the text block is narrower than the tile and centred', box.width < box.tile - 100 && Math.abs(box.left - 12 - box.right) < 20, JSON.stringify(box))
  const saved = await page.evaluate(async () => (await window.api.getConfig()).config.settings)
  check('width cap and contrast are saved (4.5 keeps its decimal)', saved.readingWidthCols === 80 && saved.minimumContrastRatio === 4.5, JSON.stringify([saved.readingWidthCols, saved.minimumContrastRatio]))
  // Reading theme + turning the cap off restores the full width.
  await page.click('[data-testid="open-settings"]')
  await page.selectOption('[data-testid="set-terminalTheme"]', 'reading')
  await page.fill('[data-testid="set-readingWidthCols"]', '0')
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await closeSettings()
  await sleep(500)
  check('the Reading theme applies live', (await bg()) === 'rgb(21, 24, 30)', await bg())
  const cols2 = await ptyCols()
  check('turning the cap off gives the full width back', cols2 === cols0, `${cols0} -> ${cols2}`)
  await page.click('[data-testid="open-settings"]')
  await page.fill('[data-testid="set-readingWidthCols"]', 'wide')
  check('a non-number width disables Save', await page.isDisabled('[data-testid="settings-save"]'))
} catch (e) {
  check('appearance flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'appearance')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
