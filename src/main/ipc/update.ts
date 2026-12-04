import { app, shell } from 'electron'
import { RELEASES_URL } from '../../shared/version'
import { checkForUpdate } from '../update/check'
import { handle } from './handle'

export function registerUpdate(): void {
  // Only on a user click (Settings > Updates). The automatic, opt-in check lives in app/updates.ts.
  handle('update:check', () => checkForUpdate(app.getVersion()))
  handle('update:openReleases', () => shell.openExternal(RELEASES_URL))
}
