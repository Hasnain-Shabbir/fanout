import type { BrowserWindow } from 'electron'
import type { ConfigStore } from '../config/store'
import type { Notifier } from '../notify/notify'
import type { TrayIcon } from '../notify/tray'
import type { PtyManager } from '../pty/PtyManager'
import type { ChatManager } from '../chat/ChatManager'
import type { Dictation } from '../speech/Dictation'
import type { LimitGuard } from '../limits/LimitGuard'
import type { StatusService } from '../status/service'
import type { EventsWatcher } from '../hooks/files'
import type { PtyStatus } from '../../shared/types'

/**
 * The app's shared main-process state. Services are created once in `app/services.ts` after `app.whenReady()`;
 * everything else reads them through this object instead of module-level `let`s.
 */
export const ctx = {
  win: null as BrowserWindow | null,
  store: undefined as unknown as ConfigStore,
  ptys: undefined as unknown as PtyManager,
  status: undefined as unknown as StatusService,
  chats: undefined as unknown as ChatManager,
  dictation: undefined as unknown as Dictation,
  limits: undefined as unknown as LimitGuard,
  notifier: undefined as unknown as Notifier,
  tray: undefined as unknown as TrayIcon,
  hookWatcher: null as EventsWatcher | null,
  /** Worktree the renderer is showing; used to skip notifications for what you're already looking at. */
  activeKey: null as string | null,
  lastWorktreeStatus: {} as Record<string, PtyStatus>
}

/** Folders the user picked with the native dialog this session (the only non-default places a workspace file may go). */
export const approvedWorkspaceDirs = new Set<string>()

/**
 * Worktrees created through this app in this session whose post-create command has not run yet.
 * The post-create command only ever runs for these (never for pre-existing worktrees), once.
 */
export const pendingPostCreate = new Set<string>()

// Test-only (set by e2e/harness.mjs): run without ever showing, focusing or activating a window, so automated runs do not
// steal focus from whatever the developer is doing. Not a user setting.
export const E2E_BACKGROUND = process.env.FANOUT_E2E_BG === '1'

export const send = (channel: string, ...args: unknown[]) => {
  if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send(channel, ...args)
}
