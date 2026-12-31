import { app } from 'electron'
import { join } from 'node:path'
import { ConfigStore } from '../config/store'
import { EventsWatcher, hookPaths } from '../hooks/files'
import { Notifier } from '../notify/notify'
import { TrayIcon } from '../notify/tray'
import { PtyManager } from '../pty/PtyManager'
import { createBatcher } from '../pty/batcher'
import { StatusService } from '../status/service'
import { allowMemory } from '../chat/allowStore'
import { ChatManager } from '../chat/ChatManager'
import { Dictation } from '../speech/Dictation'
import { updateBadge } from './badge'
import { notifyAttention } from './notifyAttention'
import { onHookEvents } from './hookEvents'
import { createLimitGuard } from './limits'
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
      ctx.limits.update()
    },
    (changes) => {
      for (const c of changes) if (c.notify) notifyAttention(c.meta.projectId, c.meta.worktreePath, c.notify)
    }
  )
  // Loaded on first use: the SDK is only needed once a chat is opened.
  ctx.chats = new ChatManager(
    async () => (await import('@anthropic-ai/claude-agent-sdk')).query,
    (id, e) => {
      send('chat:event', id, e)
      if (e.type === 'state') ctx.limits.update()
    },
    notifyAttention,
    allowMemory
  )
  // FANOUT_SPEECH_BIN is test-only (a fake helper, so tests never open the microphone).
  const helper = app.isPackaged ? join(process.resourcesPath, 'speech/fanout-speech') : process.env.FANOUT_SPEECH_BIN || join(app.getAppPath(), 'build/speech/fanout-speech')
  ctx.dictation = new Dictation(helper, (id, e) => send('speech:event', id, e))
  ctx.limits = createLimitGuard()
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
