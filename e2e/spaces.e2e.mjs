// Spaces: a logo strip, one account and one screen per space, and nothing stops while a space is hidden.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, addProjectWithWorktree, check, closeApp, failed, launch, makeExtraRepo, makeSandbox, ptyChildren, seedConfig, settledPtyCount, typeInTerm, waitTerm } from './harness.mjs'

const sb = makeSandbox('spaces')
seedConfig(sb, { settings: { claudeAccounts: [{ name: 'Personal', configDir: join(sb.root, 'claude-personal') }], defaultAccountName: 'Company' } })
const { app, page, pid } = await launch(sb)
const visible = '.term[data-visible="true"]'
const paneTabs = () => page.locator('.tab-title').count()

async function newSpace(name, project, account) {
  await page.click('[data-testid="new-space"]')
  await page.fill('[data-testid="space-name"]', name)
  if (account) await page.selectOption('[data-testid="space-account"]', account)
  await page.check(`[data-testid="space-project-${project}"]`)
  await page.click('[data-testid="space-save"]')
  await page.waitForSelector(`[data-testid="space-${name}"][aria-pressed="true"]`)
}

try {
  await addProjectAndWorktree(page, app, sb, 'work-wt')
  await addProjectWithWorktree(page, app, makeExtraRepo(sb, 'side'), 1, 'home-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  check('there is no logo strip until a space exists', (await page.locator('.spaces').count()) === 0)

  await newSpace('Work', 'repo')
  check('the new space lists only its project', (await page.locator('.project-name').allTextContents()).join() === 'repo')
  check('and its screen holds only its tab', (await paneTabs()) === 1)
  const running = ptyChildren(pid).length

  await newSpace('Home', 'side', 'Personal')
  check('the other space lists only its project', (await page.locator('.project-name').allTextContents()).join() === 'side')
  check('and its screen holds only its tab', (await paneTabs()) === 1 && (await page.locator(visible).count()) === 1)
  const after = await settledPtyCount(pid, running)
  check('switching keeps every session running', after === running, `${running} -> ${after} ${JSON.stringify(ptyChildren(pid))}`)

  await page.click('[data-testid="new-claude"]')
  await waitTerm(page, /account-dir: claude-personal\./)
  check('a new session signs in with the account of its space', true)
  await typeInTerm(page, 'bell\r')
  await page.click('[data-testid="space-Work"]')
  await page.waitForSelector('[data-testid="space-Home"] [data-testid="space-badge"]')
  check('a hidden session that needs you badges its logo', (await paneTabs()) === 1)

  await page.keyboard.press('Meta+j')
  await page.waitForSelector('[data-testid="space-Home"][aria-pressed="true"]')
  check('⌘J jumps to it, in its own space', (await paneTabs()) === 2)

  await page.click('[data-testid="space-all"]')
  check('All lists every project', (await page.locator('.project-name').count()) === 2)
  await page.click('.wt-row[data-wt="work-wt"]')
  await page.waitForFunction(() => document.querySelector('[data-testid="sb-space"]')?.textContent === 'Work')
  check('opening another space’s worktree from All shows that screen', (await paneTabs()) === 1)

  await page.click('[data-testid="space-Home"]', { button: 'right' })
  page.once('dialog', (d) => void d.accept())
  await page.click('[data-testid="space-delete"]')
  await page.waitForSelector('[data-testid="space-Home"]', { state: 'detached' })
  check('deleting a space keeps its project and its sessions', (await page.locator('.project-name').count()) === 2 && (await settledPtyCount(pid, running + 1)) === running + 1)
  await page.click('.wt-row[data-wt="home-wt"]')
  await page.waitForFunction(() => !document.querySelector('[data-testid="sb-space"]'))
  check('its tabs are on the screen for projects outside any space', (await paneTabs()) === 2)

  const saved = JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
  check('the config keeps one space with one project', saved.spaces.length === 1 && saved.projects.filter((p) => p.spaceId === saved.spaces[0].id).length === 1)
} catch (e) {
  check('spaces flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'spaces')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
