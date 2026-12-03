// Group files tab: list, edit and save, conflict with a change on disk, new file, read-only files, delete.
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep } from './harness.mjs'

const sb = makeSandbox('groupfiles')
const { app, page, pid } = await launch(sb)
const cfg = () => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
try {
  await addProjectAndWorktree(page, app, sb, 'gf-wt')
  const slug = await page.evaluate(async () => {
    const { config } = await window.api.getConfig()
    const p = config.projects[0]
    const wts = await window.api.listWorktrees(p.id)
    const g = await window.api.groupCreate({ name: 'Files test', members: wts.slice(0, 1).map((w) => ({ projectId: p.id, worktreePath: w.path, role: 'backend' })) })
    return g.slug
  })
  const dir = join(sb.data, 'groups', slug)
  await page.reload()
  await page.waitForSelector('[data-testid^="sb-group-"]')
  await page.hover('[data-testid="sb-group-Files test"]')
  await page.click('[data-testid="sb-group-Files test"] [data-testid="sb-group-more"]')
  await page.click('[data-testid="sb-group-edit-files"]')
  await page.waitForSelector('[data-testid="gf-item"][data-rel="BRIEF.md"]')
  check('the group folder files are listed', (await page.locator('[data-testid="gf-item"]').count()) >= 5)

  await page.click('[data-testid="gf-item"][data-rel="BRIEF.md"]')
  await page.fill('[data-testid="gf-editor"]', '# My brief\n')
  check('Save is enabled after an edit', await page.isEnabled('[data-testid="gf-save"]'))
  await page.click('[data-testid="gf-save"]')
  await sleep(300)
  check('Save writes the file', readFileSync(join(dir, 'BRIEF.md'), 'utf8') === '# My brief\n')

  await page.fill('[data-testid="gf-editor"]', '# Mine\n')
  writeFileSync(join(dir, 'BRIEF.md'), '# Claude wrote this\n')
  utimesSync(join(dir, 'BRIEF.md'), new Date(), new Date(Date.now() + 5000))
  await page.click('[data-testid="gf-save"]')
  await page.waitForSelector('[data-testid="gf-conflict"]')
  check('a change on disk is not overwritten silently', readFileSync(join(dir, 'BRIEF.md'), 'utf8') === '# Claude wrote this\n')
  await page.click('[data-testid="gf-overwrite"]')
  await sleep(300)
  check('Overwrite then saves my text', readFileSync(join(dir, 'BRIEF.md'), 'utf8') === '# Mine\n')

  await page.click('[data-testid="gf-item"][data-rel="GROUP.md"]')
  check('the generated GROUP.md is read-only', (await page.getAttribute('[data-testid="gf-editor"]', 'readonly')) !== null && (await page.isDisabled('[data-testid="gf-delete"]')))

  await page.click('[data-testid="gf-new"]')
  await page.fill('[data-testid="gf-newname"]', 'design/erd.mmd')
  await page.press('[data-testid="gf-newname"]', 'Enter')
  await page.waitForSelector('[data-testid="gf-item"][data-rel="design/erd.mmd"]')
  check('New file creates it on disk', existsSync(join(dir, 'design/erd.mmd')))
  await page.click('[data-testid="gf-new"]')
  await page.fill('[data-testid="gf-newname"]', '../escape.md')
  await page.press('[data-testid="gf-newname"]', 'Enter')
  await sleep(300)
  check('a path outside the folder is refused', !existsSync(join(dir, '..', 'escape.md')))

  page.on('dialog', (d) => void d.accept())
  await page.click('[data-testid="gf-item"][data-rel="design/erd.mmd"]')
  await page.click('[data-testid="gf-delete"]')
  await sleep(400)
  check('Delete removes the file', !existsSync(join(dir, 'design/erd.mmd')))
  check('the config never stored file contents', !JSON.stringify(cfg()).includes('My brief'))

  page.removeAllListeners('dialog')
  await page.click('[data-testid="gf-item"][data-rel="BRIEF.md"]')
  await page.fill('[data-testid="gf-editor"]', '# unsaved draft\n')
  let asked = false
  page.once('dialog', (d) => { asked = true; void d.dismiss() })
  await page.keyboard.press('Meta+W')
  await sleep(400)
  check('closing the tab with unsaved edits asks first, and Cancel keeps it', asked && (await page.locator('[data-testid="group-files"]').count()) === 1)
  page.once('dialog', (d) => void d.accept())
  await page.keyboard.press('Meta+W')
  await page.waitForSelector('[data-testid="group-files"]', { state: 'detached' })
  check('confirming closes it', true)
  await page.keyboard.press('Meta+Shift+G')
  await page.waitForSelector('[data-testid="group-files"]')
  check('Cmd+Shift+G opens the files of this worktree’s group', true)
} catch (e) {
  check('group files flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'groupfiles')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
