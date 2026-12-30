// Activity rail (Explorer / Changes beside a running terminal) and per-project Claude accounts.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, waitTerm } from './harness.mjs'

const sb = makeSandbox('sidebar')
const { app, page, pid } = await launch(sb)
const visibleTerm = '.term[data-visible="true"]'
try {
  await addProjectAndWorktree(page, app, sb, 'side-wt')
  await waitTerm(page, /account-dir: \./)
  check('without accounts, a terminal gets no CLAUDE_CONFIG_DIR and no badge', (await page.locator('[data-testid="account-badge"]').count()) === 0)
  writeFileSync(join(sb.root, 'repo-worktrees/side-wt/README.md'), 'changed\n')

  await page.click('[data-testid="rail-changes"]')
  await page.waitForSelector('[data-testid="cp-file-README.md"]', { timeout: 20000 })
  check('Changes lists the changed file of the current worktree', true)
  await page.click('[data-testid="cp-file-README.md"]')
  await page.waitForSelector('[data-testid="diff-view"][data-visible="true"] [data-testid="diff-lines"]')
  check('a click opens its diff beside the still-visible terminal', (await page.locator(visibleTerm).count()) === 1)
  check('the diff tab hides its own file list', await page.locator('[data-testid="diff-files"]').isHidden())

  await page.click('[data-testid="rail-explorer"]')
  await page.click('[data-testid="fv-explorer"] [data-testid="fv-file"][data-path="README.md"]')
  await page.waitForSelector('[data-testid="files-view"][data-visible="true"] [data-testid="code-editor"]')
  check('a file opened from the Explorer shows in the editor', (await page.textContent('[data-testid="code-editor"] .cm-content')).includes('changed'))
  check('and the terminal is still visible', (await page.locator(visibleTerm).count()) === 1)

  await page.click('[data-testid="open-settings"]')
  await page.fill('[data-testid="set-defaultAccountName"]', 'Company')
  await page.fill('[data-testid="set-claudeAccounts"]', `Personal = ${join(sb.root, 'claude-personal')}`)
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-back"]')

  await page.click('[data-testid="rail-projects"]')
  await page.waitForSelector('.project-row [data-testid="account-badge"]')
  check('projects show the default account by name', (await page.textContent('.project-row [data-testid="account-badge"]')) === 'Company')

  await page.hover('.project-row')
  await page.click('[data-testid="project-more"]')
  await page.click('[data-testid="project-settings"]')
  await page.selectOption('[data-testid="project-account"]', 'Personal')
  await page.locator('[data-testid="project-setup"]').evaluate((f) => f.requestSubmit())
  await page.waitForSelector('[data-testid="project-setup"]', { state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.project-row [data-testid="account-badge"]')?.textContent === 'Personal')
  check('the project now shows the chosen account', true)

  await page.locator(visibleTerm).click()
  await page.click('[data-testid="new-claude"] >> nth=0')
  await waitTerm(page, /account-dir: claude-personal\./)
  check('a new session starts with that account folder', true)
  const tabs = await page.locator('.tab[data-kind="claude"] [data-testid="account-badge"]').allTextContents()
  check('each tab keeps the account it started with', JSON.stringify([...tabs].sort()) === JSON.stringify(['Company', 'Personal']), JSON.stringify(tabs))
} catch (e) {
  check('sidebar flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'sidebar')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
