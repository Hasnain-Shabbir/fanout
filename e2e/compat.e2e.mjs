// Backward compatibility: a config.json written by the build BEFORE groups/keybindings/themes/copy-list existed must load
// unchanged, keep every old value, get defaults for the new fields, and the old behaviours must still work.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, closeApp, failed, launch, makeSandbox, seedConfig, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('compat')
writeFileSync(join(sb.repo, '.envrc'), 'use flake\n') // the old env copy did NOT copy this; see the note in the report
// The exact shape an M4b-era config had: no `groups`, no terminalKeys/keybindings/theme/font fields, old project fields only.
seedConfig(sb, {
  projects: [{ id: 'old-p1', name: 'legacy', repoPath: sb.repo, group: 'Old group', postCreateCommand: 'echo SETUP-OUT', copyEnv: true, muted: true }],
  ui: { collapsed: {}, sidebarHidden: false },
  settings: { autoStartClaude: true, claudeArgs: ['--model', 'opus'], editorCmd: 'code', scrollback: 12345, fontSize: 15, statusQuietMs: 3000, statusMinWorkMs: 5000, statusEchoMs: 400, notifyEnabled: true, gitPollMs: 12000, cursorBlink: false }
})
const { app, page, pid } = await launch(sb)
try {
  await page.waitForSelector('.project-name')
  const cfg = await page.evaluate(async () => (await window.api.getConfig()).config)
  check('the old project is still there with its fields', cfg.projects.length === 1 && cfg.projects[0].name === 'legacy' && cfg.projects[0].group === 'Old group' && cfg.projects[0].postCreateCommand === 'echo SETUP-OUT' && cfg.projects[0].copyEnv === true && cfg.projects[0].muted === true)
  check('old settings keep their values', cfg.settings.scrollback === 12345 && cfg.settings.fontSize === 15 && JSON.stringify(cfg.settings.claudeArgs) === JSON.stringify(['--model', 'opus']))
  check('new settings get defaults (groups, themes, fonts, key maps)', Array.isArray(cfg.groups) && cfg.groups.length === 0 && cfg.settings.terminalTheme === 'midnight' && cfg.settings.lineHeightPct === 125 && cfg.settings.copyClean === false && cfg.settings.readingWidthCols === 110 && cfg.settings.minimumContrastRatio === 4.5 && cfg.settings.terminalKeys['Shift+Enter'] === '\x1b\r' && Object.keys(cfg.settings.keybindings).length === 0)
  check('the project shows in the sidebar under its old group', (await page.locator('.group-row[data-group="Old group"]').count()) === 1)
  check('no Feature groups section appears when there are no groups', (await page.locator('[data-testid="sb-groups"]').count()) === 0)
  check('the project folder header keeps its sidebar styling (not the dialog list styling)', (await page.locator('.group-row[data-group="Old group"]').evaluate((e) => getComputedStyle(e).textTransform)) === 'uppercase')

  // Old behaviour: create a worktree with the project's saved "copy env" default and post-create command.
  await page.locator('.project-row').first().hover()
  await page.locator('.project-row').first().locator('button[title="New worktree"]').click({ force: true })
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', 'old-flow')
  check('the create dialog still offers the saved post-create command', (await page.locator('[data-testid="postcreate-preview"]').count()) === 1)
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="old-flow"]')
  await page.waitForSelector('.tab.shell')
  check('the post-create command still runs in a setup shell tab', /SETUP-OUT/.test(await waitTerm(page, /SETUP-OUT/)))
  await page.locator('.tab.claude').first().click()
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/old-flow')
  check('the saved Claude args are still used for the session', /--model/.test(await page.evaluate(() => document.querySelector('.term[data-visible="true"] .xterm-rows')?.innerText ?? '')))
  check('the .env file is still copied by the saved default', existsSync(join(wt, '.env')))
  await sleep(300)
  const after = JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
  check('saving did not drop or rename any old field', after.projects[0].copyEnv === true && after.projects[0].postCreateCommand === 'echo SETUP-OUT' && after.settings.scrollback === 12345 && after.schemaVersion === 1)
} catch (e) {
  check('compat flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'compat')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
