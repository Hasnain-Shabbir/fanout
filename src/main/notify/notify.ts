import { Notification, app, type BrowserWindow } from 'electron'
import type { NotifyKind } from '../status/status'

/** macOS notifications + dock badge. Bodies only carry project/branch names, never terminal text. */
export class Notifier {
  private live = new Set<Notification>() // keep references so click handlers survive GC

  constructor(
    private getWindow: () => BrowserWindow | null,
    private onActivate: (projectId: string, path: string) => void
  ) {}

  notify(kind: NotifyKind, projectId: string, path: string, projectName: string, label: string): void {
    if (!Notification.isSupported()) return
    const n = new Notification({
      title: kind === 'needs-input' ? 'Needs your input' : 'Claude finished',
      body: `${projectName} / ${label}`,
      silent: false
    })
    this.live.add(n)
    const done = () => this.live.delete(n)
    n.on('close', done)
    n.on('failed', done)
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

  setBadge(count: number): void {
    app.dock?.setBadge(count > 0 ? String(count) : '')
  }
}
