// Markdown styling: raw markdown / diff blocks in a CLAUDE terminal get colour decorations and a copy button;
// shells are untouched; turning the setting off removes everything; text itself is never changed.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, openShellTab, sleep, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('markdown')
const sample = join(sb.root, 'md-sample.txt')
const RAW = [
  'Title: Fix sidebar rows clipping',
  '',
  '## Summary',
  'Rows now **truncate with an ellipsis** and use `min-width: 0`.',
  '- first bullet',
  '',
  '```diff',
  '- .wt-row { height: auto; }',
  '+ .wt-row { height: 28px; }',
  '```',
  'END-MD'
]
writeFileSync(sample, RAW.join('\n') + '\n')
const { app, page, pid } = await launch(sb)
const term = '.term[data-visible="true"]'
/** Count of rendered cells whose computed colour matches (decorations are applied by xterm as cell colours). */
const colourCount = (prop, rgb) => page.evaluate(([sel, prop, rgb]) => [...document.querySelectorAll(`${sel} .xterm-rows span`)].filter((e) => getComputedStyle(e)[prop] === rgb).length, [term, prop, rgb])
const copyButtons = () => page.locator(`${term} .xterm-decoration`).filter({ hasText: /cop(y|ied)/ }).count()
/** Decorations render shortly after output (debounce + paint), so positive checks poll instead of trusting one sleep. */
const settle = async (read, ok, ms = 8000) => {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) {
    await sleep(200)
    v = await read()
  }
  return v
}
const setStyling = async (on) => {
  await page.click('[data-testid="open-settings"]')
  const box = page.locator('[data-testid="set-markdownStyling"]')
  if ((await box.isChecked()) !== on) await box.click()
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
}
const printSample = async (marker = /END-MD/) => {
  await typeInTerm(page, `cat:${sample}`)
  await page.keyboard.press('Enter')
  await waitTerm(page, marker)
  await sleep(500) // > the 120 ms debounce
}
try {
  await addProjectAndWorktree(page, app, sb, 'md')
  await waitTerm(page, /FAKE-CLAUDE-READY/)

  check('off by default: no colours, no copy button', (await printSample(), (await colourCount('backgroundColor', 'rgb(18, 53, 31)')) === 0 && (await copyButtons()) === 0))

  await setStyling(true)
  await sleep(600)
  check('added diff line gets the green tint', (await settle(() => colourCount('backgroundColor', 'rgb(18, 53, 31)'), (n) => n > 0)) > 0)
  check('removed diff line gets the red tint', (await settle(() => colourCount('backgroundColor', 'rgb(62, 26, 30)'), (n) => n > 0)) > 0)
  check('heading text is coloured', (await settle(() => colourCount('color', 'rgb(165, 180, 255)'), (n) => n > 0)) > 0)
  check('code span is coloured', (await settle(() => colourCount('color', 'rgb(118, 227, 234)'), (n) => n > 0)) > 0)
  const one = await settle(copyButtons, (n) => n === 1)
  check('the opening fence gets exactly one copy button', one === 1, String(one))
  const text = await page.evaluate((sel) => document.querySelector(`${sel} .xterm-rows`).innerText, term)
  check('no character was changed (markers still visible)', text.includes('## Summary') && text.includes('**truncate with an ellipsis**') && text.includes('`min-width: 0`'))

  await page.locator(`${term} .xterm-decoration`).filter({ hasText: /cop(y|ied)/ }).click()
  await sleep(300)
  const clip = await app.evaluate(({ clipboard }) => clipboard.readText())
  check('the copy button copies exactly the block', clip === '- .wt-row { height: auto; }\n+ .wt-row { height: 28px; }', JSON.stringify(clip))

  // A diff block nested inside an outer ```text block (a PR description in a code block) is tinted too, and the outer button copies it whole.
  const nested = join(sb.root, 'md-nested.txt')
  writeFileSync(nested, ['```text', '## Evidence', '```diff', '- nested-old', '+ nested-new', '```', '**after**', '```', 'END-NESTED'].join('\n') + '\n')
  const greenBefore = await colourCount('backgroundColor', 'rgb(18, 53, 31)')
  await typeInTerm(page, `cat:${nested}`)
  await page.keyboard.press('Enter')
  await waitTerm(page, /END-NESTED/)
  await sleep(600)
  check('a nested diff block is tinted', (await settle(() => colourCount('backgroundColor', 'rgb(18, 53, 31)'), (n) => n > greenBefore)) > greenBefore)
  const three = await settle(copyButtons, (n) => n === 3)
  check('outer and inner fences each get a copy button', three === 3, String(three))
  // Button order in the DOM is not guaranteed, so click each one and look for the outer block's text.
  const expectedOuter = '## Evidence\n```diff\n- nested-old\n+ nested-new\n```\n**after**'
  const copies = []
  const nButtons = await copyButtons()
  for (let i = 0; i < nButtons; i++) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('')) // so a click that does nothing cannot pass on a stale value
    // dispatchEvent: the button may be scrolled out of the visible rows; its click handler must still work.
    await page.locator(`${term} .xterm-decoration`).filter({ hasText: /cop(y|ied)/ }).nth(i).dispatchEvent('click')
    copies.push(await settle(() => app.evaluate(({ clipboard }) => clipboard.readText()), (t) => t !== '', 3000))
  }
  const outer = copies.find((c) => c === expectedOuter)
  check('one button copies the whole outer block, nested fence included', outer === expectedOuter, JSON.stringify(copies))

  // Plan / question text: label, answer line and divider get colour (deltas: the same colours also appear elsewhere).
  const qa = join(sb.root, 'md-qa.txt')
  writeFileSync(qa, ['❓ Q3 - Mac Intel build: Do you want Intel Macs too?', '', '➡️ Stay arm64-only for v1.', '', '---', '1. First step', 'END-QA'].join('\n') + '\n')
  const before = { label: await colourCount('color', 'rgb(242, 204, 96)'), answer: await colourCount('color', 'rgb(126, 231, 135)'), divider: await colourCount('color', 'rgb(112, 122, 138)') }
  await typeInTerm(page, `cat:${qa}`)
  await page.keyboard.press('Enter')
  await waitTerm(page, /END-QA/)
  check('a question label is coloured', (await settle(() => colourCount('color', 'rgb(242, 204, 96)'), (n) => n > before.label)) > before.label)
  check('an answer line is coloured', (await settle(() => colourCount('color', 'rgb(126, 231, 135)'), (n) => n > before.answer)) > before.answer)
  check('a divider is dimmed', (await settle(() => colourCount('color', 'rgb(112, 122, 138)'), (n) => n > before.divider)) > before.divider)
  check('plan/question text keeps every character', (await page.evaluate((sel) => document.querySelector(`${sel} .xterm-rows`).innerText, term)).includes('Q3 - Mac Intel build: Do you want Intel Macs too?'))

  // Long output: overlays follow the screen instead of piling up over the whole scrollback.
  const long = join(sb.root, 'md-long.txt')
  writeFileSync(long, ['## TOP-HEADING', ...Array.from({ length: 1500 }, (_, i) => `## Section ${i} with \`code\` and **bold**`), 'END-LONG'].join('\n') + '\n')
  await typeInTerm(page, `cat:${long}`)
  await page.keyboard.press('Enter')
  await waitTerm(page, /END-LONG/)
  await sleep(600)
  const overlays = await page.locator(`${term} .xterm-decoration`).count()
  check('overlays stay bounded after long output', overlays > 0 && overlays < 600, String(overlays))
  await page.locator(term).hover()
  for (let i = 0; i < 60 && !/TOP-HEADING/.test(await page.evaluate((sel) => document.querySelector(`${sel} .xterm-rows`).innerText, term)); i++) await page.mouse.wheel(0, -4000)
  await sleep(600)
  check('scrolling up colours the older text', (await settle(() => colourCount('color', 'rgb(165, 180, 255)'), (n) => n > 0)) > 0)
  const after = await page.locator(`${term} .xterm-decoration`).count()
  check('overlays stay bounded after scrolling', after < 600, String(after))
  await page.mouse.wheel(0, 1000000)

  // A shell tab is never styled (git/code output would be misread).
  await openShellTab(page)
  await sleep(600)
  await typeInTerm(page, `cat '${sample}'`)
  await page.keyboard.press('Enter')
  await waitTerm(page, /END-MD/)
  await sleep(500)
  check('shell tabs are not styled', (await colourCount('backgroundColor', 'rgb(18, 53, 31)')) === 0 && (await copyButtons()) === 0)
  await page.locator('.tab.claude').first().click()
  await sleep(400)

  await setStyling(false)
  await sleep(500)
  check('turning it off removes the colours and the button live', (await colourCount('backgroundColor', 'rgb(18, 53, 31)')) === 0 && (await copyButtons()) === 0)
  const saved = await page.evaluate(async () => (await window.api.getConfig()).config.settings.markdownStyling)
  check('the setting is saved', saved === false)
} catch (e) {
  check('markdown flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'markdown')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
