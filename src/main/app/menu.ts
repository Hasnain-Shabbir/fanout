import { Menu, app } from 'electron'
import { send } from './state'

export function buildMenu(): void {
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
          item('Close Tab', 'close-tab', 'CmdOrCtrl+W'),
          { type: 'separator' },
          item('Open in VS Code', 'open-editor', 'CmdOrCtrl+Shift+O')
        ]
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          item('Quick Switcher…', 'quick-switch', 'CmdOrCtrl+P'),
          item('Toggle Sidebar', 'toggle-sidebar', 'CmdOrCtrl+B'),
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
      { role: 'windowMenu' }
    ])
  )
}
