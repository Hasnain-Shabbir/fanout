import { join } from 'node:path'
import { BrowserWindow, shell } from 'electron'
import { E2E_BACKGROUND, ctx, send } from './state'
import { isAllowedPermission, isAppUrl } from './trust'

export function createWindow(): void {
  const win = new BrowserWindow({
    show: !E2E_BACKGROUND,
    width: 1400,
    height: 900,
    minWidth: 640,
    minHeight: 500,
    backgroundColor: '#101514',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !E2E_BACKGROUND // a hidden window must keep running timers at full speed under test
    }
  })
  ctx.win = win
  // No remote content: block navigation away from our own page and new windows; open external links in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!isAppUrl(url, process.env.ELECTRON_RENDERER_URL)) e.preventDefault()
  })
  // Deny every web permission except clipboard writes (the copy buttons).
  const session = win.webContents.session
  session.setPermissionRequestHandler((_wc, permission, done) => done(isAllowedPermission(permission)))
  session.setPermissionCheckHandler((_wc, permission) => isAllowedPermission(permission))
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.on('focus', () => send('app:focus'))
  win.on('blur', () => send('app:blur'))
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}
