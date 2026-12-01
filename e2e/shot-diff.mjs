// Dev helper (not part of npm run e2e): screenshot the diff pane against a throwaway worktree.
import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, closeApp, launch, makeSandbox, sleep, waitTerm } from './harness.mjs'
const out = process.argv[2]
const sb = makeSandbox('shotdiff')
const { app, page, pid } = await launch(sb)
try {
  await page.setViewportSize({ width: 1400, height: 820 }).catch(() => undefined)
  await addProjectAndWorktree(page, app, sb, 'auth-feature')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/auth-feature')
  writeFileSync(join(wt, 'src/app.ts'), 'export const a = 1\nexport const b = 3\nexport const c = 4\n')
  writeFileSync(join(wt, 'README.md'), 'hello\nsecond line that was added\n')
  writeFileSync(join(wt, 'notes.txt'), 'brand new\n')
  await page.click('[data-testid="open-diff"]')
  await page.waitForSelector('[data-testid="diff-file-src/app.ts"]')
  await page.click('[data-testid="diff-file-src/app.ts"]')
  await sleep(600)
  await page.screenshot({ path: out })
} finally {
  await closeApp(app, pid, 'shotdiff')
  sb.cleanup()
}
