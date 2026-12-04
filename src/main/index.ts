import { join } from 'node:path'
import { BrowserWindow, app } from 'electron'
import { E2E_BACKGROUND } from './app/state'
import { buildMenu } from './app/menu'
import { installQuitHandler } from './app/quit'
import { initServices, startHookWatcher } from './app/services'
import { maybeCheckForUpdate } from './app/updates'
import { createWindow } from './app/window'
import { DATA_DIR_NAME, migrateLegacyDataDir } from './config/migrateDataDir'
import { registerIpc } from './ipc'

// If the terminal that launched the app (npm run dev, or `| tail`) goes away, writing to stdout/stderr fails
// with EPIPE. That must never surface as an "Uncaught Exception" dialog: logging is best-effort.
for (const s of [process.stdout, process.stderr]) {
  s?.on?.('error', (e: NodeJS.ErrnoException) => {
    if (e.code !== 'EPIPE') throw e
  })
}

// A stray async failure (e.g. spawn EAGAIN) must never take the whole app down. Log the message only, never terminal text.
process.on('uncaughtException', (e) => console.error('[main] uncaughtException:', e?.message ?? e))
process.on('unhandledRejection', (e) => console.error('[main] unhandledRejection:', (e as Error)?.message ?? e))

app.setName('Fanout')
// FANOUT_DATA_DIR is for tests only; default is ~/Library/Application Support/Fanout (copied once from the pre-rename folder).
if (!process.env.FANOUT_DATA_DIR) migrateLegacyDataDir(app.getPath('appData'))
app.setPath('userData', process.env.FANOUT_DATA_DIR || join(app.getPath('appData'), DATA_DIR_NAME))

void app.whenReady().then(() => {
  if (E2E_BACKGROUND) app.dock?.hide() // no Dock icon, no bounce, no app activation
  initServices()
  registerIpc()
  startHookWatcher()
  buildMenu()
  createWindow()
  void maybeCheckForUpdate()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

installQuitHandler()
