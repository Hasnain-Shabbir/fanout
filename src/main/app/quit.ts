import { spawn } from 'node:child_process'
import { app } from 'electron'
import { ctx } from './state'

/** Quit: hang up every pty, wait (bounded, ~2s) for them to really exit, SIGKILL stragglers, then quit for real. */
export function installQuitHandler(): void {
  app.on('window-all-closed', () => app.quit())
  // node-pty joins one waitpid thread per pty at teardown, so a child that never dies would hang the quit.
  let quitting = false
  app.on('before-quit', (e) => {
    ctx.status?.dispose()
    ctx.hookWatcher?.stop()
    ctx.chats?.closeAll()
    ctx.dictation?.cancel()
    if (quitting || !ctx.ptys || ctx.ptys.count() === 0) return
    e.preventDefault()
    quitting = true
    // Bounded quit: after the terminals have ended, Electron's own teardown has (intermittently, seen with group sessions) failed to exit
    // although nothing is left to wait for, with the main thread stuck in native code (so a JS timer cannot help). A detached helper
    // outside this process ends it 4s later if it is still here; if the app exited normally the kill hits nothing. Config writes are
    // atomic and already done. Root cause not found; this only bounds the delay.
    void ctx.ptys.shutdown().finally(() => {
      try {
        spawn('/bin/sh', ['-c', 'sleep 4; kill -9 "$1" 2>/dev/null', 'sh', String(process.pid)], { detached: true, stdio: 'ignore' }).unref()
      } catch {
        /* best effort */
      }
      app.quit()
    })
  })
  process.on('exit', () => ctx.ptys?.killAll())
}
