// Quit-hang hunt (parent): runs stress-pty-child.cjs in several modes, optionally under CPU load, and reports
// any run whose output stalls (a blocked main thread / stuck spawn-helper). Not part of `npm run e2e`.
//   node e2e/stress-pty.mjs [runs=5] [iterations=150] [loadProcs=8]
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { ROOT } from './harness.mjs'

const runs = Number(process.argv[2] || 5)
const iterations = Number(process.argv[3] || 150)
const loadProcs = Number(process.argv[4] || 8)
const electron = join(ROOT, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
const STALL_MS = 8000

const load = Array.from({ length: loadProcs }, () => spawn('/usr/bin/yes', [], { stdio: ['ignore', 'ignore', 'ignore'] }))
const ps = () => execFileSync('ps', ['-axo', 'pid=,ppid=,stat=,command='], { encoding: 'utf8' })
let stalls = 0
let total = 0

for (const mode of ['spawn-kill', 'burst', 'quit-race']) {
  for (let r = 1; r <= runs; r++) {
    total++
    const res = await new Promise((resolve) => {
      const c = spawn(electron, [join(ROOT, 'e2e/stress-pty-child.cjs'), mode, String(iterations)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
      let last = Date.now()
      let lastLine = ''
      c.stdout.on('data', (d) => {
        last = Date.now()
        lastLine = String(d).trim().split('\n').pop()
      })
      c.stderr.on('data', (d) => (lastLine = `stderr: ${String(d).slice(0, 200)}`))
      const t = setInterval(() => {
        if (Date.now() - last > STALL_MS) {
          clearInterval(t)
          const snapshot = ps()
            .split('\n')
            .filter((l) => /spawn-helper/.test(l) || l.includes(String(c.pid)))
            .slice(0, 8)
            .join('\n')
          let sampled = ''
          if (process.env.STRESS_SAMPLE) {
            try {
              sampled = execFileSync('sample', [String(c.pid), '1', '-mayDie'], { encoding: 'utf8', timeout: 20000 }).split('\n').filter((l) => /Thread_|Call graph|uv_|pty|fork|spawn|open|read|wait|kevent|poll/i.test(l)).slice(0, 40).join('\n')
            } catch (e) {
              sampled = `sample failed: ${String(e).slice(0, 100)}`
            }
          }
          if (sampled) console.log(sampled)
          try {
            process.kill(c.pid, 'SIGKILL')
          } catch {
            /* gone */
          }
          resolve({ stalled: true, lastLine, snapshot })
        }
      }, 500)
      c.on('exit', (code) => {
        clearInterval(t)
        resolve({ stalled: false, code, lastLine })
      })
    })
    if (res.stalled) {
      stalls++
      console.log(`STALL  mode=${mode} run=${r} after "${res.lastLine}"\n${res.snapshot}`)
    } else {
      console.log(`ok     mode=${mode} run=${r} exit=${res.code} last="${res.lastLine}"`)
    }
    try {
      execFileSync('pkill', ['-f', `${ROOT}/node_modules/node-pty/.*spawn-helper`]) // only this repo's helper, never other apps' node-pty
    } catch {
      /* none left */
    }
  }
}
load.forEach((p) => p.kill())
console.log(`${stalls} stall(s) in ${total} runs (load procs: ${loadProcs})`)
process.exit(stalls ? 1 : 0)
