import { Notification, app, type BrowserWindow } from 'electron'
import type { NotifyKind } from '../status/status'
import type { NotifyTestResult } from '../../shared/notifications'

const TEST_WAIT_MS = 4000

/** macOS notifications + dock badge. Bodies only carry project/branch names, never terminal text. */
export class Notifier {
  private live = new Set<Notification>() // keep references so click handlers survive GC
  /** Last reason macOS gave for refusing a notification (shown in Settings; never contains terminal text). */
  lastError: string | null = null

  constructor(
    private getWindow: () => BrowserWindow | null,
    private onActivate: (projectId: string, path: string) => void
  ) {}

  notify(kind: NotifyKind, projectId: string, path: string, projectName: string, label: string): void {
    if (!Notification.isSupported()) return
    const n = new Notification({
      title: kind === 'needs-input' ? 'Needs your input' : 'Claude finished',
      body: `${projectName} / ${label}`,
      silent: true // the app plays its own sound (notifySounds), even when notifications are blocked
    })
    this.live.add(n)
    const done = () => this.live.delete(n)
    n.on('close', done)
    n.on('show', () => (this.lastError = null))
    n.on('failed', (_e, error) => {
      this.lastError = error
      console.warn('[notify] macOS refused a notification:', error)
      done()
    })
    n.on('click', () => {
      done()
      const w = this.getWindow()
      if (w && !w.isDestroyed()) {
        if (w.isMinimized()) w.restore()
        w.show()
        w.focus()
      }
      this.onActivate(projectId, path)
    })
    n.show()
  }

  /** A plan limit was reached. Only the limit, the account name and a count: no session text. */
  limit(title: string, body: string): void {
    if (!Notification.isSupported()) return
    const n = new Notification({ title, body, silent: true })
    this.live.add(n)
    n.on('close', () => this.live.delete(n))
    n.on('failed', (_e, error) => {
      this.lastError = error
      this.live.delete(n)
    })
    n.on('click', () => {
      this.live.delete(n)
      const w = this.getWindow()
      if (w && !w.isDestroyed()) {
        if (w.isMinimized()) w.restore()
        w.show()
        w.focus()
      }
    })
    n.show()
  }

  /** Shows a test notification and reports what macOS did with it. 'no-answer' = neither shown nor refused within a few seconds. */
  test(): Promise<NotifyTestResult> {
    if (!Notification.isSupported()) return Promise.resolve({ result: 'unsupported' })
    return new Promise((resolve) => {
      const n = new Notification({ title: 'Fanout test notification', body: 'Notifications are working.', silent: true })
      this.live.add(n)
      let settled = false
      const finish = (r: NotifyTestResult) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(r)
      }
      const timer = setTimeout(() => finish({ result: 'no-answer' }), TEST_WAIT_MS)
      n.on('show', () => {
        this.lastError = null
        finish({ result: 'shown' })
      })
      n.on('failed', (_e, error) => {
        this.lastError = error
        this.live.delete(n)
        finish({ result: 'failed', error })
      })
      n.on('close', () => this.live.delete(n))
      n.show()
    })
  }

  setBadge(count: number): void {
    app.dock?.setBadge(count > 0 ? String(count) : '')
  }
}
