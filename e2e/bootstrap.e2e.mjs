// New-worktree bootstrap: untracked local config (.claude, .agents, .env*) is suggested, saved per project, shown in the
// create dialog and copied without overwriting what git already checked out.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { check, closeApp, failed, launch, makeSandbox, newWorktreeButton, projectMenu, sleep, stubFolderPicker } from './harness.mjs'

const sb = makeSandbox('bootstrap')
// A tracked file inside .claude (git will check it out) plus untracked/ignored local config.
mkdirSync(join(sb.repo, '.claude/commands'), { recursive: true })
writeFileSync(join(sb.repo, '.claude/commands/tracked.md'), 'TRACKED')
execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.claude/commands/tracked.md'], { cwd: sb.repo })
execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'claude commands'], { cwd: sb.repo })
writeFileSync(join(sb.repo, '.claude/settings.local.json'), '{"local":true}')
writeFileSync(join(sb.repo, '.claude/commands/tracked.md'), 'EDITED-IN-MAIN') // must NOT overwrite the worktree's checked-out copy
mkdirSync(join(sb.repo, '.agents/skills'), { recursive: true })
writeFileSync(join(sb.repo, '.agents/skills/s.md'), 'SKILL')

const { app, page, pid } = await launch(sb)
const cfg = () => JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8'))
try {
  await stubFolderPicker(app, sb.repo)
  await page.click('[data-testid="add-project"]')
  await page.waitForSelector('.project-name')

  await projectMenu(page, 'project-settings')
  await page.waitForSelector('[data-testid="copy-candidates"] [data-testid="cand-.claude"]')
  check('untracked .claude and .agents are suggested', (await page.locator('[data-testid="cand-.agents"]').count()) === 1)
  check('.env is suggested too (ignored file)', (await page.locator('[data-testid="cand-.env"]').count()) === 1)
  check('the default list covers env files and skills', (await page.inputValue('[data-testid="copypaths-input"]')) === '.env*\n.claude\n.agents\nCLAUDE.local.md')
  check('copying is ticked without the user doing anything', await page.isChecked('[data-testid="project-setup"] input[type=checkbox]'))
  await page.fill('[data-testid="copypaths-input"]', '.env*')
  await page.click('[data-testid="cand-.claude"]')
  await page.click('[data-testid="cand-.agents"]')
  check('clicking suggestions adds them to the list', (await page.inputValue('[data-testid="copypaths-input"]')) === '.env*\n.claude\n.agents')
  await page.fill('[data-testid="copypaths-input"]', '.env*\n../escape')
  check('a path outside the checkout is rejected inline', (await page.isDisabled('[data-testid="project-setup"] button:has-text("Save")')) && (await page.locator('[data-testid="copypaths-error"]').count()) === 1)
  await page.fill('[data-testid="copypaths-input"]', '.env*\n.claude\n.agents')
  await page.click('[data-testid="project-setup"] button:has-text("Save")')
  await page.waitForSelector('[data-testid="project-setup"]', { state: 'detached' })
  check('the list is saved on the project', JSON.stringify(cfg().projects[0].copyPaths) === JSON.stringify(['.env*', '.claude', '.agents']), JSON.stringify(cfg().projects[0]))

  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  const preview = await page.textContent('[data-testid="copy-preview"]')
  check('the create dialog shows exactly what will be copied', /\.env\*\s+\.claude\s+\.agents/.test(preview), preview)
  await page.fill('input[placeholder="auth"]', 'boot')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="boot"]')
  await sleep(500)
  const wt = join(sb.root, 'repo-worktrees/boot')
  check('untracked .claude/settings.local.json was copied', existsSync(join(wt, '.claude/settings.local.json')) && readFileSync(join(wt, '.claude/settings.local.json'), 'utf8') === '{"local":true}')
  check('.agents folder was copied', existsSync(join(wt, '.agents/skills/s.md')))
  check('.env (ignored) was copied', existsSync(join(wt, '.env')))
  check('the tracked file git checked out was NOT overwritten', readFileSync(join(wt, '.claude/commands/tracked.md'), 'utf8') === 'TRACKED')
} catch (e) {
  check('bootstrap flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'bootstrap')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
