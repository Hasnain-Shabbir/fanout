// Groups: members can be brand-new worktrees on new branches, created while making the group (no need to create them first).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox } from './harness.mjs'

const sb = makeSandbox('groups-new')
const { app, page, pid } = await launch(sb)
const cfg = () => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
try {
  await addProjectAndWorktree(page, app, sb, 'existing-wt')
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-form"]')
  await page.fill('[data-testid="group-name-input"]', 'F02 Billing')

  // Row 0: an existing worktree. Row 1: a new worktree on a new branch.
  await page.selectOption('[data-testid="group-wt-0"]', { label: 'repo / existing-wt' })
  await page.selectOption('[data-testid="group-wt-1"]', { label: '＋ New worktree and branch…' })
  await page.waitForSelector('[data-testid="group-fresh-1"]')
  check('Create stays disabled until the new branch has a name', await page.isDisabled('[data-testid="group-create"]'))
  await page.waitForSelector('[data-testid="group-fresh-base-1"] .bsel-val:not(.ph)')
  check('the base branch defaults to the default branch', ((await page.textContent('[data-testid="group-fresh-base-1"]')) ?? '').includes('main'))
  await page.fill('[data-testid="group-fresh-branch-1"]', 'feature/billing-api')
  check('the folder name is shown', ((await page.textContent('[data-testid="group-fresh-1"] code')) ?? '') === 'feature-billing-api')
  check('Create is enabled once complete', !(await page.isDisabled('[data-testid="group-create"]')))
  await page.click('[data-testid="group-create"]')
  await page.waitForSelector('[data-testid="group-detail"]', { timeout: 30000 })

  const g = cfg().groups[0]
  const newPath = join(sb.root, 'repo-worktrees/feature-billing-api')
  check('the new worktree exists on disk', existsSync(join(newPath, '.git')))
  check('the group has both members, the second being the new worktree', g.members.length === 2 && g.members[1].worktreePath.endsWith('repo-worktrees/feature-billing-api') && g.members[0].worktreePath.endsWith('existing-wt'), JSON.stringify(g.members))
  check('the new branch exists and is checked out there', sb.git('-C', newPath, 'rev-parse', '--abbrev-ref', 'HEAD').trim() === 'feature/billing-api')
  await page.click('[data-testid="group-detail"] >> text=Close').catch(() => {})
} catch (e) {
  check('groups-new flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'groups-new')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
