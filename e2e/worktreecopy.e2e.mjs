// A new worktree gets the ignored local files (env, skills) by default, and the menu fills one that lacks them.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox } from './harness.mjs'

const sb = makeSandbox('wtcopy')
const put = (rel) => {
  mkdirSync(join(sb.repo, rel, '..'), { recursive: true })
  writeFileSync(join(sb.repo, rel), 'x\n')
}
writeFileSync(join(sb.repo, '.git/info/exclude'), '.claude/\n.agents/\n')
put('.claude/skills/review/SKILL.md')
put('.claude/worktrees/other/big.txt')
put('.agents/skills/x/SKILL.md')

const { app, page, pid } = await launch(sb)
const wt = join(sb.root, 'repo-worktrees/copy-wt')
const has = (rel) => existsSync(join(wt, rel))
try {
  await addProjectAndWorktree(page, app, sb, 'copy-wt')
  check('a new worktree gets env files and skills without ticking anything', has('.env') && has('.claude/skills/review/SKILL.md') && has('.agents/skills/x/SKILL.md'))
  check("Claude Code's own worktrees are not copied", !has('.claude/worktrees'))

  rmSync(join(wt, '.claude'), { recursive: true, force: true })
  await page.hover('.wt-row[data-wt="copy-wt"]')
  await page.click('.wt-row[data-wt="copy-wt"] [data-testid="wt-more"]')
  await page.click('[data-testid="wt-copy-local"]')
  await page.waitForSelector('.toast >> text=Copied 1 file')
  check('the menu puts missing files back into an existing worktree', has('.claude/skills/review/SKILL.md'))
} catch (e) {
  check('worktree copy flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'wtcopy')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
