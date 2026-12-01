// /context breakdown: clicking the ctx chip asks the user's own claude for the report (read-only) and shows the categories.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, waitTerm } from './harness.mjs'

const sb = makeSandbox('context')
const { app, page, pid } = await launch(sb)
const argsLog = () => { try { return readFileSync(join(sb.root, 'claude-p-args.log'), 'utf8') } catch { return '' } }
try {
  await addProjectAndWorktree(page, app, sb, 'ctx-wt')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  const wt = join(sb.root, 'repo-worktrees/ctx-wt')
  const id = '77777777-7777-4777-8777-777777777777'
  const dir = join(sb.sessions, wt.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${id}.jsonl`), [
    { type: 'user', cwd: wt, message: { role: 'user', content: 'hello' } },
    { type: 'assistant', cwd: wt, message: { role: 'assistant', model: 'claude-sonnet-5-5', usage: { input_tokens: 2, cache_read_input_tokens: 60000, cache_creation_input_tokens: 1000, output_tokens: 500 }, content: [{ type: 'text', text: 'hi' }] } }
  ].map((l) => JSON.stringify(l)).join('\n') + '\n')

  await page.click('.wt-row[data-wt="main"]')
  await page.waitForFunction(() => document.querySelector('.statusbar')?.textContent?.includes('branch: main'))
  await page.waitForTimeout(1500)
  await page.click('.wt-row[data-wt="ctx-wt"]')
  await page.waitForSelector('[data-testid="ctx-chip"]', { timeout: 10000 })
  check('nothing asked Claude before the click (no timers, no automatic call)', argsLog() === '')

  await page.click('[data-testid="ctx-chip"]')
  await page.waitForSelector('[data-testid="context-total"]', { timeout: 20000 })
  check('the dialog shows used / window / percent', /72\.9k of 1m tokens · 7%/.test((await page.textContent('[data-testid="context-total"]')) ?? ''), await page.textContent('[data-testid="context-total"]'))
  const cats = await page.locator('[data-testid="context-categories"] .ctx-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-cat')))
  check('every category of /context is listed', cats.includes('System prompt') && cats.includes('Messages') && cats.includes('Free space') && cats.includes('Memory files'), JSON.stringify(cats))
  const msg = await page.locator('[data-testid="context-categories"] .ctx-item[data-cat="Messages"]').textContent()
  check('a category shows its tokens and its share of what is loaded', /35\.3k/.test(msg) && /48%/.test(msg), msg)
  const order = await page.locator('[data-testid="context-categories"] .ctx-item:not(.muted)').evaluateAll((els) => els.map((e) => e.getAttribute('data-cat')))
  check('the list is sorted largest first', order[0] === 'Messages' && order[1] === 'System tools', JSON.stringify(order))
  check('the detail tables are there (memory files, skills, MCP tools)', (await page.locator('[data-testid="context-section"]').count()) >= 3)
  await page.click('[data-testid="context-view-grid"]')
  await page.waitForSelector('[data-testid="context-grid"]')
  check('the grid has 200 cells like Claude\'s own /context', (await page.locator('[data-testid="context-grid"] .ctx-cell').count()) === 200)
  check('deferred tools take no cell in the grid', (await page.locator('[data-testid="context-grid"] .ctx-cell[data-cat*="deferred"]').count()) === 0)
  check('Messages fill several cells, in the Messages colour group', (await page.locator('[data-testid="context-grid"] .ctx-cell[data-cat="Messages"]').count()) >= 5)

  await page.click('[data-testid="context-view-list"]')
  const log = argsLog()
  check('it ran `claude -p /context --resume <id> --no-session-persistence` (nothing saved)', log.includes('-p /context') && log.includes(`--resume ${id}`) && log.includes('--no-session-persistence'), log)

  await page.click('[data-testid="context-refresh"]')
  await page.waitForFunction(() => !document.querySelector('[data-testid="context-refresh"]')?.disabled)
  check('Refresh asks again', argsLog().trim().split('\n').length === 2, argsLog())

  // main refuses a session id that is not one of this worktree's sessions.
  const refused = await page.evaluate(async (path) => {
    const { config } = await window.api.getConfig()
    try {
      await window.api.claudeContext(config.projects[0].id, path, '88888888-8888-4888-8888-888888888888')
      return 'ran'
    } catch (e) {
      return String(e.message ?? e)
    }
  }, wt)
  check('main refuses a session that is not in this worktree', /does not belong/.test(refused), refused)
  const bad = await page.evaluate(async (path) => {
    const { config } = await window.api.getConfig()
    try {
      await window.api.claudeContext(config.projects[0].id, path, '--resume; rm -rf ~')
      return 'ran'
    } catch (e) {
      return String(e.message ?? e)
    }
  }, wt)
  check('main refuses anything that is not a session id', /Not a session id/.test(bad), bad)
  check('neither refusal started claude', argsLog().trim().split('\n').length === 2)
} catch (e) {
  check('context flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'context')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
