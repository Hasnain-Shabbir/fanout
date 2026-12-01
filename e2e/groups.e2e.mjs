// Groups: create a group from two worktrees, import scope from a throwaway reference folder, see what changed, remove.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, newWorktreeButton, sleep } from './harness.mjs'

const sb = makeSandbox('groups')
const ref = join(sb.root, 'scope-ref')
const put = (rel, text) => {
  mkdirSync(join(ref, rel, '..'), { recursive: true })
  writeFileSync(join(ref, rel), text)
}
put('roles/R01-super-admin.md', '# R01\n\n## Authentication\nLogs in with credentials.\nResets the password.\n\n## Facilities Management\nInvites facilities.\n')
put('roles/R02-attorney.md', '# R02\n\n## Registration / Login\nEmail and password.\n')
put('features/F01-auth.md', '# F01 Auth\n\nSections: [R01 › Authentication](../roles/R01-super-admin.md#authentication); [R02](../roles/R02-attorney.md#registration--login)\nBroken: [gone](../roles/R09-gone.md#x)\n')
put('clickup-tasks/phase-1/frontend/01-auth.md', '# Frontend 01\n\n**Source**\nroles/R01-super-admin.md › Authentication (source L51-L57)\n')
const outside = join(sb.root, 'outside.md')
writeFileSync(outside, '# Secret\nTOP SECRET\n')

const treeHash = (dir) => {
  const h = createHash('sha256')
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name)
      e.isDirectory() ? walk(p) : h.update(p + readFileSync(p))
    }
  }
  walk(dir)
  return h.digest('hex')
}

const { app, page, pid } = await launch(sb)
const cfg = () => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
const queue = (...results) => app.evaluate((_, r) => { globalThis.__dialogs = r }, results)
try {
  await addProjectAndWorktree(page, app, sb, 'fe-wt')
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', 'be-wt')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="be-wt"]')
  await app.evaluate(({ dialog }) => {
    globalThis.__dialogs = []
    dialog.showOpenDialog = async () => globalThis.__dialogs.shift() ?? { canceled: true, filePaths: [] }
  })

  // 1. Create the group.
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-form"]')
  check('Create is disabled until the form is complete', await page.isDisabled('[data-testid="group-create"]'))
  await page.fill('[data-testid="group-name-input"]', 'F01 Auth')
  await page.selectOption('[data-testid="group-wt-0"]', { label: 'repo / fe-wt' })
  await page.selectOption('[data-testid="group-wt-1"]', { label: 'repo / be-wt' })
  await page.click('[data-testid="group-create"]')
  await page.waitForSelector('[data-testid="group-detail"]')
  const dir = join(sb.data, 'groups/f01-auth')
  check('the group folder was created with the starter files', ['GROUP.md', 'BRIEF.md', 'IMPLEMENTED.md', 'CONTRACT.md', 'LOG.md', 'decisions/README.md'].every((f) => existsSync(join(dir, f))))
  const gdoc = readFileSync(join(dir, 'GROUP.md'), 'utf8')
  check('GROUP.md names both members and their roles', /\*\*Frontend\*\*: repo \/ fe-wt/.test(gdoc) && /\*\*Backend\*\*: repo \/ be-wt/.test(gdoc))
  check('the group is saved in config with both members', cfg().groups.length === 1 && cfg().groups[0].members.length === 2 && cfg().groups[0].slug === 'f01-auth')
  check('the folder is under the app data dir, not in a repo', !existsSync(join(sb.repo, 'GROUP.md')) && !existsSync(join(sb.root, 'repo-worktrees/fe-wt/GROUP.md')))

  // 2. Scope: choose the reference folder, add files by hand, import.
  const before = treeHash(ref)
  await queue({ canceled: false, filePaths: [ref] })
  await page.click('[data-testid="group-choose-ref"]')
  await page.waitForFunction((p) => document.querySelector('[data-testid="group-reference"]')?.textContent === p, ref)
  check('the scope folder is shown', true)

  await queue({ canceled: false, filePaths: [outside] })
  await page.click('[data-testid="group-add-scope"]')
  await page.waitForSelector('.toast')
  check('a file outside the scope folder is refused', /not \.md files inside the scope folder/.test(await page.textContent('.toast')))
  await page.click('.toast')

  await queue({ canceled: false, filePaths: [join(ref, 'features/F01-auth.md'), join(ref, 'clickup-tasks/phase-1/frontend/01-auth.md')] })
  await page.click('[data-testid="group-add-scope"]')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="group-entries"] .gd-entry').length === 2)
  check('both files were added by hand and listed', true)
  check('the entries are saved relative to the scope folder', JSON.stringify(cfg().groups[0].scopeEntries) === JSON.stringify(['features/F01-auth.md', 'clickup-tasks/phase-1/frontend/01-auth.md']))

  await page.click('[data-testid="group-import"]')
  await page.waitForSelector('[data-testid="group-scope-summary"]')
  const sum = await page.textContent('[data-testid="group-scope-summary"]')
  check('the summary counts files and sections (a section pointed at twice is copied once) and tokens', /2\s*files/.test(sum) && /2\s*sections/.test(sum) && /tokens/.test(sum), sum)
  check('the copy matches the originals right after import', (await page.locator('[data-testid="group-scope-uptodate"]').count()) === 1)
  check('the broken pointer is reported, not dropped', /1 pointer could not be followed/.test(await page.textContent('[data-testid="scope-unresolved"]')))

  const scopeDir = join(dir, 'scope')
  const slice = readdirSync(join(scopeDir, 'slices')).find((f) => f.includes('R01-super-admin--authentication'))
  const body = readFileSync(join(scopeDir, 'slices', slice), 'utf8')
  check('a copied section is word for word the original', body.endsWith('## Authentication\nLogs in with credentials.\nResets the password.\n'))
  check('the copy says where it came from', /source: roles\/R01-super-admin\.md/.test(body) && /lines: 3-5/.test(body))
  check('the index exists and lists the slices', /Slices/.test(readFileSync(join(scopeDir, 'SCOPE-INDEX.md'), 'utf8')) && existsSync(join(scopeDir, 'manifest.json')))
  check('the original scope folder is untouched', treeHash(ref) === before)
  check('nothing was written into the worktrees', !existsSync(join(sb.root, 'repo-worktrees/fe-wt/scope')) && !existsSync(join(sb.root, 'repo-worktrees/be-wt/scope')))

  // 3. The original changes: the dialog notices, re-import fixes it.
  put('roles/R01-super-admin.md', '# R01\n\n## Authentication\nLogs in with credentials.\nResets the password and revokes sessions.\n\n## Facilities Management\nInvites facilities.\n')
  await page.click('[data-testid="groups-dialog"] >> text=Close')
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-scope-changed"]')
  check('a changed original is flagged', /Authentication/.test(await page.textContent('[data-testid="group-scope-changed"]')))
  await page.click('[data-testid="group-import"]')
  await page.waitForSelector('[data-testid="group-scope-uptodate"]')
  check('re-import refreshes the copy', readFileSync(join(scopeDir, 'slices', readdirSync(join(scopeDir, 'slices')).find((f) => f.includes('authentication'))), 'utf8').includes('revokes sessions'))

  // 3b. Keep the ADRs: the only thing meant to outlive the group.
  writeFileSync(join(dir, 'decisions/001-session-timeout.md'), '# 001 Session timeout\nStatus: accepted\n')
  const keep = join(sb.root, 'kept-adrs')
  mkdirSync(keep)
  writeFileSync(join(keep, '002-existing.md'), 'KEEP ME')
  writeFileSync(join(dir, 'decisions/002-existing.md'), 'DIFFERENT')
  await queue({ canceled: false, filePaths: [keep] })
  await page.click('[data-testid="group-keep-adrs"]')
  await page.waitForSelector('[data-testid="group-adr-note"]')
  const note = await page.textContent('[data-testid="group-adr-note"]')
  check('Keep the ADRs copies decisions to the chosen folder', existsSync(join(keep, '001-session-timeout.md')) && /1 copied/.test(note), note)
  check('the README is not copied and an existing ADR is not overwritten', !existsSync(join(keep, 'README.md')) && readFileSync(join(keep, '002-existing.md'), 'utf8') === 'KEEP ME' && /1 already there/.test(note), note)

  // 4. Remove: keep the folder, then a new group with the same name must not reuse it.
  await page.click('[data-testid="group-remove"]')
  await page.click('[data-testid="group-remove-keep"]')
  await page.waitForSelector('[data-testid="group-form"]')
  check('removing a group keeps its folder when asked', existsSync(dir) && cfg().groups.length === 0)
  await page.fill('[data-testid="group-name-input"]', 'F01 Auth')
  await page.selectOption('[data-testid="group-wt-0"]', { label: 'repo / fe-wt' })
  await page.selectOption('[data-testid="group-wt-1"]', { label: 'repo / be-wt' })
  await page.click('[data-testid="group-create"]')
  await page.waitForSelector('[data-testid="group-detail"]')
  check('a new group with the same name gets a fresh folder (no mixing with old notes)', cfg().groups[0].slug === 'f01-auth-2' && existsSync(join(sb.data, 'groups/f01-auth-2/GROUP.md')))
  await page.click('[data-testid="group-remove"]')
  await page.click('[data-testid="group-remove-delete"]')
  await page.waitForSelector('[data-testid="group-form"]')
  check('"Remove and delete the folder" deletes only that group folder', !existsSync(join(sb.data, 'groups/f01-auth-2')) && existsSync(dir))

  // 5. Safety over IPC.
  const errs = await page.evaluate(async () => {
    const r = {}
    for (const [k, f] of Object.entries({
      badMember: () => window.api.groupCreate({ name: 'x', members: [{ projectId: 'nope', worktreePath: '/tmp', role: 'FE' }] }),
      noMembers: () => window.api.groupCreate({ name: 'x', members: [] }),
      unknown: () => window.api.groupImportScope('nope')
    })) {
      try { await f(); r[k] = 'allowed' } catch (e) { r[k] = String(e.message ?? e) }
    }
    return r
  })
  check('a member that is not a known worktree is refused', errs.badMember !== 'allowed', errs.badMember)
  check('a group needs at least one member', /1 to 4/.test(errs.noMembers), errs.noMembers)
  check('importing an unknown group is refused', /Unknown group/.test(errs.unknown), errs.unknown)
} catch (e) {
  check('groups flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'groups')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
