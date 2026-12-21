// Dev servers per worktree: a real HTTP server started inside one worktree shows up on that worktree only; open and stop work.
import { spawn } from 'node:child_process'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, sleep } from './harness.mjs'
import { join } from 'node:path'

const sb = makeSandbox('servers')
const { app, page, pid } = await launch(sb)
let server
try {
  await app.evaluate(({ shell }) => {
    globalThis.__opened = []
    shell.openExternal = async (u) => void globalThis.__opened.push(u) // never launch a real browser from a test
  })
  await addProjectAndWorktree(page, app, sb, 'srv-a')
  const wtPath = join(sb.root, 'repo-worktrees/srv-a')

  // A real server whose working directory is inside the worktree (a subfolder, like apps/web).
  const sub = join(wtPath, 'src')
  server = spawn(process.execPath, ['-e', "const s=require('http').createServer((q,r)=>r.end('ok')).listen(0,'127.0.0.1',()=>console.log('PORT='+s.address().port))"], { cwd: sub, stdio: ['ignore', 'pipe', 'inherit'] })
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

  // Polling is >= 5s: force a refresh by collapsing/expanding is racy, so just wait for the next tick.
  await page.waitForSelector(`.wt-row[data-wt="srv-a"] .srv-pill[data-port="${port}"]`, { timeout: 30000 })
  check('the server shows as a port pill on its own worktree', true)
  check('the Running strip lists it with its port', (await page.locator(`[data-testid="running-strip"] .run-row[data-port="${port}"]`).count()) === 1)
  check('the main worktree has no server pill', (await page.locator('.wt-row[data-wt="main"] .srv-pill').count()) === 0)

  await page.click('.wt-row[data-wt="srv-a"]')
  await page.waitForSelector('[data-testid="srv-summary"]')
  check('the status bar lists the selected worktree’s server', (await page.textContent('[data-testid="srv-summary"]')).includes(`:${port}`))

  await page.click(`[data-testid="srv-open-${port}"]`)
  let opened = []
  for (let i = 0; i < 50 && opened.length === 0; i++) {
    await sleep(100)
    opened = await app.evaluate(() => globalThis.__opened)
  }
  check('clicking the status-bar port opens http://localhost:<port>', opened.length === 1 && opened[0] === `http://localhost:${port}`, JSON.stringify(opened))

  // Stop from the worktree menu.
  page.on('dialog', (d) => void d.accept())
  await page.hover('.wt-row[data-wt="srv-a"]')
  await page.click('.wt-row[data-wt="srv-a"] [data-testid="wt-more"]')
  await page.click(`[data-testid="server-stop-${port}"]`)
  await page.waitForSelector(`.wt-row[data-wt="srv-a"] .srv-pill`, { state: 'detached', timeout: 15000 })
  check('Stop ends the process and the pill disappears', true)
  await sleep(300)
  check('the server process is gone', server.exitCode !== null || server.signalCode !== null, `exit=${server.exitCode} sig=${server.signalCode}`)

  // Safety: open/stop refuse a port/pid that is not attributed to the worktree.
  const err = await page.evaluate(async ([p, path]) => {
    const { config } = await window.api.getConfig()
    try {
      await window.api.serverOpen(config.projects[0].id, path, p)
      return 'allowed'
    } catch (e) {
      return String(e.message ?? e)
    }
  }, [port, wtPath])
  check('open refuses a port that is no longer a server of the worktree', /no longer running/.test(err), err)

  // The global Servers dialog lists servers of every worktree and can stop them.
  const startServer = async () => {
    const sv = spawn(process.execPath, ['-e', "const s=require('http').createServer((q,r)=>r.end('ok')).listen(0,'127.0.0.1',()=>console.log('PORT='+s.address().port))"], { cwd: sub, stdio: ['ignore', 'pipe', 'inherit'] })
    const prt = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('server did not start')), 8000)
      sv.stdout.on('data', (d) => {
        const m = /PORT=(\d+)/.exec(String(d))
        if (m) {
          clearTimeout(t)
          resolve(Number(m[1]))
        }
      })
    })
    return { sv, prt }
  }
  // Several servers on one worktree: ONE count pill on the row, one strip row each, Stop from the strip.
  const m1 = await startServer()
  const m2 = await startServer()
  await page.waitForSelector('.wt-row[data-wt="srv-a"] .srv-pill[data-count="2"]', { timeout: 30000 })
  check('two servers on one worktree show as a single count pill', (await page.locator('.wt-row[data-wt="srv-a"] .srv-pill').count()) === 1)
  check('the strip has a row for each', (await page.locator('[data-testid="running-strip"] .run-row').count()) === 2)
  await page.click(`[data-testid="run-stop-${m1.prt}"]`)
  await page.waitForSelector(`.wt-row[data-wt="srv-a"] .srv-pill[data-port="${m2.prt}"]`, { timeout: 30000 })
  check('Stop in the strip ends one server and the row shows the remaining port', true)
  await page.click(`[data-testid="run-stop-${m2.prt}"]`)
  await page.waitForSelector('[data-testid="running-strip"]', { state: 'detached', timeout: 30000 })
  check('the strip disappears when nothing is running', true)
  const second = await startServer()
  server = second.sv
  await page.click('[data-testid="open-servers"]')
  await page.waitForSelector(`[data-testid="servers-stop-${second.prt}"]`, { timeout: 15000 })
  check('the Servers dialog lists a running server', true)
  await page.click(`[data-testid="servers-stop-${second.prt}"]`)
  await page.waitForSelector('[data-testid="servers-empty"]', { timeout: 15000 })
  check('Stop in the Servers dialog ends it and the list empties', true)
  await sleep(300)
  check('that process is gone too', second.sv.exitCode !== null || second.sv.signalCode !== null)
} catch (e) {
  check('servers flow ran without exception', false, String(e))
} finally {
  try { server?.kill() } catch { /* gone */ }
  await closeApp(app, pid, 'servers')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
