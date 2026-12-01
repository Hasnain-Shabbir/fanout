// Dev helper (not part of npm run e2e): memory and CPU of the app's processes with several worktrees and terminals open.
// Usage: node e2e/profile.mjs   (runs in the background like every e2e; prints a table)
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, closeApp, launch, makeSandbox, newWorktreeButton, sleep, waitTerm } from './harness.mjs'

const sb = makeSandbox('profile')
const { app, page, pid } = await launch(sb)

const procs = () => {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,cputime=,comm='], { encoding: 'utf8' })
    .split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => {
      const m = /^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l)
      return m && { pid: +m[1], ppid: +m[2], rssMb: +m[3] / 1024, cpu: m[4], comm: m[5] }
    })
    .filter(Boolean)
  const mine = new Map([[pid, rows.find((r) => r.pid === pid)]])
  for (let grew = true; grew; ) {
    grew = false
    for (const r of rows) if (!mine.has(r.pid) && mine.has(r.ppid)) (mine.set(r.pid, r), (grew = true))
  }
  return [...mine.values()].filter(Boolean)
}
const secs = (t) => { // "m:ss.hh" or "h:mm:ss"
  const p = t.split(':').map(parseFloat)
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]
}
const kind = (r) => (r.pid === pid ? 'main' : /Renderer/.test(r.comm) ? 'renderer' : /GPU/.test(r.comm) ? 'gpu' : /Helper/.test(r.comm) ? 'utility' : /zsh|bash|sh$|fake|claude|node$/.test(r.comm) ? 'pty/child' : 'other')
const summary = () => {
  const by = {}
  for (const r of procs()) {
    const k = kind(r)
    ;(by[k] ??= { n: 0, mb: 0 }).n++
    by[k].mb += r.rssMb
  }
  const total = Object.values(by).reduce((s, v) => s + v.mb, 0)
  return { by, total }
}
const print = (label) => {
  const { by, total } = summary()
  console.log(`\n== ${label}: total ${total.toFixed(0)} MB`)
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].mb - a[1].mb)) console.log(`   ${k.padEnd(10)} ${String(v.n).padStart(2)} proc  ${v.mb.toFixed(0).padStart(5)} MB`)
}
const cpuOver = async (ms) => {
  const a = new Map(procs().map((r) => [r.pid, secs(r.cpu)]))
  await sleep(ms)
  const out = {}
  for (const r of procs()) {
    const d = secs(r.cpu) - (a.get(r.pid) ?? secs(r.cpu))
    const k = kind(r)
    out[k] = (out[k] ?? 0) + (d / (ms / 1000)) * 100
  }
  return out
}

try {
  await page.evaluate(() => 0)
  print('just started')
  const names = ['feature-a', 'feature-b', 'feature-c']
  await addProjectAndWorktree(page, app, sb, names[0])
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  for (const n of names.slice(1)) {
    await newWorktreeButton(page, 0)
    await page.waitForSelector('[data-testid="branch-base"] .bsel-val:not(.ph)')
    await page.fill('input[placeholder="auth"]', n)
    await page.click('button:has-text("Create & open")')
    await page.waitForSelector(`.wt-row[data-wt="${n}"]`)
    await sleep(700)
  }
  for (const n of names) {
    await page.click(`.wt-row[data-wt="${n}"]`)
    await sleep(500)
    await page.click('[data-testid="new-shell"]')
    await sleep(500)
  }
  await sleep(4000)
  print('3 worktrees, 6 terminals, idle')
  const idle = await cpuOver(15000)
  console.log('   idle CPU % over 15s:', Object.entries(idle).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  |  '))

  // Fill every terminal's scrollback with 30k lines.
  const big = join(sb.root, 'big.txt')
  writeFileSync(big, Array.from({ length: 30000 }, (_, i) => `line ${i} ${'x'.repeat(100)}`).join('\n') + '\n')
  const tabs = await page.locator('.tab').count()
  for (let i = 0; i < tabs; i++) {
    await page.locator('.tab').nth(i).click()
    await sleep(300)
    await page.keyboard.type(`cat ${big}`)
    await page.keyboard.press('Enter')
    await sleep(2500)
  }
  await sleep(3000)
  print('after 30k lines in each of 6 terminals')
  const busy = await cpuOver(10000)
  console.log('   CPU % over 10s afterwards:', Object.entries(busy).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  |  '))
  console.log(`   scrollback setting: ${(await page.evaluate(async () => (await window.api.getConfig()).config.settings.scrollback))}`)
} finally {
  await closeApp(app, pid, 'profile')
  sb.cleanup()
}
