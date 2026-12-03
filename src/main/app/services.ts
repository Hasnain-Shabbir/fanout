import { app } from 'electron'
import { ConfigStore } from '../config/store'
import { EventsWatcher, hookPaths } from '../hooks/files'
import { Notifier } from '../notify/notify'
import { TrayIcon } from '../notify/tray'
import { PtyManager } from '../pty/PtyManager'
import { createBatcher } from '../pty/batcher'
import { StatusService } from '../status/service'
import { shouldNotify, worktreeKey } from '../status/status'
import { updateBadge } from './badge'
import { onHookEvents } from './hookEvents'
import { ctx, send } from './state'

/** Creates the long-lived services once, after `app.whenReady()`. Handlers read them through `ctx`. */
export function initServices(): void {
  ctx.store = new ConfigStore(app.getPath('userData'))
  ctx.notifier = new Notifier(
    () => ctx.win,
    (projectId, path) => send('notify:focus', projectId, path)
  )
  ctx.tray = new TrayIcon(
    () => ctx.win,
    (projectId, path) => send('notify:focus', projectId, path)
  )
  ctx.status = new StatusService(
    () => ctx.store.get().settings,
    (snap) => {
      ctx.lastWorktreeStatus = snap.worktree
      send('status:update', snap)
      updateBadge()
    },
    (changes) => {
      for (const c of changes) {
        if (!c.notify) continue
        const p = ctx.store.get().projects.find((x) => x.id === c.meta.projectId)
        if (!p) continue
        const key = worktreeKey(p.id, c.meta.worktreePath)
        if (!shouldNotify({ enabled: ctx.store.get().settings.notifyEnabled, muted: !!p.muted, windowFocused: !!ctx.win?.isFocused(), activeKey: ctx.activeKey, key })) continue
        const label = c.meta.worktreePath.split('/').pop() || c.meta.worktreePath
        ctx.notifier.notify(c.notify, p.id, c.meta.worktreePath, p.name, label)
      }
    }
  )
  // One IPC message per terminal per ~8ms instead of one per pty read (smoother under heavy output).
  const batcher = createBatcher((id, data) => send('pty:data', id, data))
  ctx.ptys = new PtyManager(
    (id, data) => {
      ctx.status.output(id, data)
      batcher.push(id, data)
    },
    (id, code, requested) => {
      batcher.flush(id)
      if (requested) ctx.status.remove(id)
      else ctx.status.exit(id)
      send('pty:exit', id, code)
    }
  )
}

export function startHookWatcher(): void {
  ctx.hookWatcher = new EventsWatcher(hookPaths(app.getPath('userData')), onHookEvents)
  ctx.hookWatcher.start()
}
