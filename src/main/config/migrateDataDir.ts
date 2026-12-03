import { cpSync, existsSync, lstatSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const DATA_DIR_NAME = 'Fanout'
export const LEGACY_DATA_DIR_NAME = 'wt-claude'

export type MigrationResult = 'copied' | 'nothing-to-do' | 'failed'

/**
 * One-time move from the pre-rename data folder. COPIES (the old folder is never touched, so a downgrade or a
 * failed run loses nothing), builds in a sibling temp folder and renames it into place so a crash cannot leave
 * a half-written data dir. `hooks/` is skipped: its script has the old events path baked in, and the app
 * rewrites it when the user re-applies status hooks.
 */
export function migrateLegacyDataDir(appData: string): MigrationResult {
  const from = join(appData, LEGACY_DATA_DIR_NAME)
  const to = join(appData, DATA_DIR_NAME)
  try {
    if (existsSync(to) || !existsSync(from) || !lstatSync(from).isDirectory()) return 'nothing-to-do'
    const tmp = `${to}.migrating`
    rmSync(tmp, { recursive: true, force: true })
    cpSync(from, tmp, {
      recursive: true,
      dereference: false,
      errorOnExist: true,
      force: false,
      filter: (src) => src !== join(from, 'hooks') && !lstatSync(src).isSymbolicLink()
    })
    renameSync(tmp, to)
    return 'copied'
  } catch (e) {
    console.error('[main] data dir migration failed:', (e as Error).message)
    return 'failed'
  }
}
