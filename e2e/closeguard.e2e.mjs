// Closing with servers running: closing a tab asks first and names the server; removing the worktree stops its servers.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep } from './harness.mjs'

const sb = makeSandbox('closeguard')
const { app, page, pid } = await launch(sb)
let server
try {
  await addProjectAndWorktree(page, app, sb, 'srv-c')
  const wtPath = join(sb.root, 'repo-worktrees/srv-c')
  server = spawn(process.execPath, ['-e', "const s=require('http').createServer((q,r)=>r.end('ok')).listen(0,'127.0.0.1',()=>console.log('PORT='+s.address().port))"], { cwd: wtPath, stdio: ['ignore', 'pipe', 'inherit'] })
  const port = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server did not start')), 8000)
    server.stdout.on('data', (d) => {
      const m = /PORT=(\d+)/.exec(String(d))
      if (m) {
        clearTimeout(t)
        resolve(Number(m[1]))
      }
    })
  })
  await page.waitForSelector(`.wt-row[data-wt="srv-c"] .srv-pill[data-port="${port}"]`, { timeout: 30000 })

  await page.click('.wt-row[data-wt="srv-c"]')
  await page.waitForSelector('.tab.claude')
  const tabs = await page.locator('.tab.claude').count()
  let asked = ''
  page.once('dialog', (d) => {
    asked = d.message()
    void d.dismiss()
  })
  await page.locator('.tab.claude .tab-x').first().click()
  await sleep(300)
  check('closing a tab while a server runs in its worktree asks first', asked.includes(`:${port}`), asked)
  check('Cancel keeps the tab open', (await page.locator('.tab.claude').count()) === tabs)

  await page.hover('.wt-row[data-wt="srv-c"]')
  await page.click('.wt-row[data-wt="srv-c"] [data-testid="wt-more"]')
  await page.click('[data-testid="wt-remove"]')
  await page.waitForSelector('[data-testid="remove-servers"]')
  check('the remove dialog says which servers will be stopped', (await page.textContent('[data-testid="remove-servers"]')).includes(`:${port}`))
  await page.click('.modal button.primary:has-text("Remove")')
  await page.waitForSelector('.wt-row[data-wt="srv-c"]', { state: 'detached', timeout: 20000 })
  await sleep(500)
  check('removing the worktree stopped its server', server.exitCode !== null || server.signalCode !== null, `exit=${server.exitCode} sig=${server.signalCode}`)
} catch (e) {
  check('closeguard flow ran without exception', false, String(e))
} finally {
  try { server?.kill() } catch { /* gone */ }
  await closeApp(app, pid, 'closeguard')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
