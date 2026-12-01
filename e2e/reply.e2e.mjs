// Reply pane: the newest Claude reply of a worktree renders as formatted markdown; links are inert; closing it kills nothing.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, ptyChildren, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('reply')
const { app, page, pid } = await launch(sb)
try {
  await addProjectAndWorktree(page, app, sb, 'reply-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/reply-wt')

  // Fixture session file in the temp sessions dir (never ~/.claude).
  const dir = join(sb.sessions, wt.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  const id = '55555555-5555-4555-8555-555555555555'
  const user = { type: 'user', cwd: wt, message: { role: 'user', content: 'Write the PR description' } }
  const reply = { type: 'assistant', cwd: wt, message: { role: 'assistant', model: 'claude-sonnet-5-5', usage: { input_tokens: 2, cache_read_input_tokens: 99998, cache_creation_input_tokens: 1000, output_tokens: 1000 }, content: [{ type: 'text', text: '## Add login\n\n- first **bold** item\n- second item\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[docs](https://example.com/x) <script>window.__pwn=1</script>' }] } }
  writeFileSync(join(dir, `${id}.jsonl`), [user, reply].map((l) => JSON.stringify(l)).join('\n') + '\n')

  // Context chip: reselect the worktree so the status bar re-reads the (just written) session file.
  await page.click('.wt-row[data-wt="main"]')
  await page.click('.wt-row[data-wt="reply-wt"]')
  await page.waitForSelector('[data-testid="ctx-chip"]', { timeout: 10000 })
  check('status bar shows the context size from the session file', ((await page.textContent('[data-testid="ctx-chip"]')) ?? '').includes('102k / 200k · 51%'), await page.textContent('[data-testid="ctx-chip"]'))

  await sleep(2500) // the worktree clicks above may start a terminal; let its process settle before counting
  const procsBefore = ptyChildren(pid).length

  await page.click('[data-testid="open-reply"]')
  await page.waitForSelector('[data-testid="reply-view"][data-visible="true"] h2')
  check('markdown heading rendered', (await page.textContent('[data-testid="reply-body"] h2')) === 'Add login')
  check('list items rendered', (await page.locator('[data-testid="reply-body"] li').count()) === 2)
  check('bold rendered', (await page.locator('[data-testid="reply-body"] strong').count()) === 1)
  check('table rendered', (await page.locator('[data-testid="reply-body"] table td').count()) === 2)
  check('links are inert text, not anchors', (await page.locator('[data-testid="reply-body"] a').count()) === 0 && (await page.locator('[data-testid="reply-body"] .md-link').count()) === 1)
  check('raw HTML is not executed', (await page.evaluate(() => window.__pwn)) === undefined && (await page.locator('[data-testid="reply-body"] script').count()) === 0)
  check('summary names the prompt', ((await page.textContent('[data-testid="reply-summary"]')) ?? '').includes('Write the PR description'))

  await page.click('.tab[data-kind="reply"] .tab-x')
  await sleep(500)
  check('closing the reply tab kills no terminal', ptyChildren(pid).length === procsBefore, `before=${procsBefore} after=${ptyChildren(pid).length}`)
} catch (e) {
  check('reply flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'reply')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
