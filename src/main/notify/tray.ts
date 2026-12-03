import { Menu, Tray, app, nativeImage, type BrowserWindow } from 'electron'
import { join } from 'node:path'

export interface WaitingItem {
  projectId: string
  path: string
  label: string
}

/** Menu-bar summary: the count of worktrees needing input and a jump list. Labels are `project / worktree` only, never terminal text. */
export class TrayIcon {
  private tray: Tray | null = null

  constructor(
    private getWindow: () => BrowserWindow | null,
    private onActivate: (projectId: string, path: string) => void
  ) {}

  update(waiting: WaitingItem[]): void {
    if (!this.tray) {
      // The "Template" suffix lets macOS tint the image for light and dark menu bars.
      const dir = app.isPackaged ? join(process.resourcesPath, 'tray') : join(app.getAppPath(), 'build/tray')
      const img = nativeImage.createFromPath(join(dir, 'FanoutTemplate.png'))
      if (img.isEmpty()) return
      img.setTemplateImage(true)
      this.tray = new Tray(img)
      this.tray.setToolTip('Fanout')
    }
    this.tray.setTitle(waiting.length > 0 ? String(waiting.length) : '')
    const show = () => {
      const w = this.getWindow()
      if (!w || w.isDestroyed()) return
      if (w.isMinimized()) w.restore()
      w.show()
      w.focus()
    }
    const rows = waiting.slice(0, 10).map((i) => ({
      label: i.label,
      click: () => {
        show()
        this.onActivate(i.projectId, i.path)
      }
    }))
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: waiting.length > 0 ? `${waiting.length} needs you` : 'Nothing needs you', enabled: false },
        ...rows,
        { type: 'separator' },
        { label: 'Open Fanout', click: show },
        { label: 'Quit', role: 'quit' }
      ])
    )
  }
}
