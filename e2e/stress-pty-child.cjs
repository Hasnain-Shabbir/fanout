// Quit-hang hunt (child). Run under Electron-as-node so it uses the SAME node-pty build the app uses:
//   ELECTRON_RUN_AS_NODE=1 <Electron binary> e2e/stress-pty-child.cjs <mode> <iterations>
// Prints "iter N" after every completed iteration; the parent watches for a stall (a blocked main thread
// inside pty.spawn would stop the output). Throwaway: spawns `cat`/`sh` in a temp dir only.
const pty = require('node-pty')
const os = require('node:os')

const mode = process.argv[2] || 'spawn-kill'
const iterations = Number(process.argv[3] || 200)
const env = { ...process.env, TERM: 'xterm-256color' }
delete env.ELECTRON_RUN_AS_NODE
const rawSpawn = () => pty.spawn('/bin/sh', ['-l', '-i'], { name: 'xterm-256color', cols: 80, rows: 24, cwd: os.tmpdir(), env })
let retries = 0
// RETRY=1: retry a failed spawn ("posix_spawnp failed") a few times, like the defensive PtyManager path.
const spawn = () => {
  for (let i = 0; ; i++) {
    try {
      return rawSpawn()
    } catch (e) {
      if (process.env.RETRY !== '1' || i >= 4) throw e
      retries++
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40)
    }
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// Resolve when the pty process has really exited (so iterations don't pile up processes past the per-user limit).
// ESCALATE=1: SIGHUP, then SIGKILL after 1s if the process is still alive (the defensive PtyManager path).
const killAndWait = (ps) =>
  Promise.all(
    ps.map(
      (p) =>
        new Promise((res) => {
          let t
          p.onExit(() => {
            clearTimeout(t)
            try {
              p.destroy() // release the master fd promptly (otherwise a tight loop exhausts the machine's pty slots)
            } catch {
              /* already closed */
            }
            res()
          })
          p.kill()
          if (process.env.ESCALATE === '1') {
            t = setTimeout(() => {
              stuck++
              try {
                process.kill(p.pid, 'SIGKILL')
              } catch {
                /* gone */
              }
            }, 1000)
          }
        })
    )
  )
let stuck = 0

async function main() {
  const live = []
  for (let i = 1; i <= iterations; i++) {
    if (mode === 'spawn-kill') {
      // spawn then kill immediately, then spawn again right away (pty numbers get recycled)
      const p = spawn()
      p.kill()
      const q = spawn()
      await sleep(Math.random() * 3)
      q.kill()
    } else if (mode === 'burst') {
      // many ptys at once, killed all together
      const ps = Array.from({ length: 3 }, spawn)
      await sleep(Math.random() * 20)
      await killAndWait(ps)
    } else if (mode === 'quit-race') {
      // spawn a few and exit the process at a random moment (like app quit right after opening terminals)
      for (let k = 0; k < 4; k++) live.push(spawn())
      if (Math.random() < 0.5) await sleep(Math.random() * 10)
      await killAndWait(live.splice(0))
    }
    console.log(`iter ${i}`)
    await sleep(0)
  }
  console.log(`done retries=${retries} sigkill-escalations=${stuck}`)
  process.exit(0)
}
void main()
