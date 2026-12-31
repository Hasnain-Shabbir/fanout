import { Menu, app, clipboard, shell } from 'electron'
import { diagnosticsText } from '../../shared/diagnostics'
import { ISSUES_URL, RELEASES_URL } from '../../shared/version'
import { send } from './state'

export function buildMenu(): void {
  app.setAboutPanelOptions({
    applicationName: 'Fanout',
    copyright: 'MIT License © 2026 Hasnain Shabbir',
    credits: 'Unofficial: not affiliated with Anthropic.\nOne real claude session per git worktree.'
  })
  // Our shortcuts are handled in the renderer (so they work while xterm has focus and Cmd+W
  // closes a tab, not the window). The menu items only display them: registerAccelerator=false.
  const item = (label: string, action: string, accelerator: string): Electron.MenuItemConstructorOptions => ({
    label,
    accelerator,
    registerAccelerator: false,
    click: () => send('app:action', action)
  })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          item('Settings…', 'open-settings', 'CmdOrCtrl+,'),
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' }
        ]
      },
      {
        label: 'File',
        submenu: [
          item('New Worktree…', 'new-worktree', 'CmdOrCtrl+N'),
          item('New Shell Tab', 'new-shell', 'CmdOrCtrl+T'),
          item('New Claude Session', 'new-claude', 'CmdOrCtrl+Shift+T'),
          item('Edit Group Files', 'group-files', 'CmdOrCtrl+Shift+G'),
          item('Search in Files', 'search-files', 'CmdOrCtrl+Shift+F'),
          item('Close Tab', 'close-tab', 'CmdOrCtrl+W'),
          { type: 'separator' },
          item('Open in VS Code', 'open-editor', 'CmdOrCtrl+Shift+O')
        ]
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          item('Go to File…', 'go-to-file', 'CmdOrCtrl+P'),
          item('Switch Worktree…', 'quick-switch', 'CmdOrCtrl+Shift+P'),
          item('Toggle Sidebar', 'toggle-sidebar', 'CmdOrCtrl+B'),
          item('Review Changes', 'open-review', 'CmdOrCtrl+Shift+R'),
          item('Split Right / Close Pane', 'toggle-split', 'CmdOrCtrl+\\'),
          item('Split Down', 'split-down', 'CmdOrCtrl+Shift+\\'),
          item('Next Session Needing Input', 'next-attention', 'CmdOrCtrl+J'),
          { type: 'separator' },
          item('Previous Worktree', 'prev-worktree', 'CmdOrCtrl+Shift+['),
          item('Next Worktree', 'next-worktree', 'CmdOrCtrl+Shift+]'),
          { type: 'separator' },
          { role: 'reload' },
          { role: 'toggleDevTools' }
        ]
      },
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [
          {
            label: 'Copy Diagnostics',
            click: () =>
              clipboard.writeText(
                diagnosticsText({
                  appVersion: app.getVersion(),
                  electron: process.versions.electron,
                  chrome: process.versions.chrome,
                  node: process.versions.node,
                  arch: process.arch,
                  macos: process.getSystemVersion()
                })
              )
          },
          { label: 'Report an Issue…', click: () => void shell.openExternal(ISSUES_URL) },
          { label: 'Releases…', click: () => void shell.openExternal(RELEASES_URL) }
        ]
      }
    ])
  )
}
