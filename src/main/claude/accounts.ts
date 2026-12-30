import { homedir } from 'node:os'
import { join } from 'node:path'
import { accountFor, expandHome } from '../../shared/accounts'
import type { Project, Settings } from '../../shared/types'
import { defaultSessionsDir } from './sessions'

/** The `CLAUDE_CONFIG_DIR` for a project's terminals, or undefined for the default login. Read from config in main only. */
export function configDirFor(settings: Settings, project: Project): string | undefined {
  const account = accountFor(settings.claudeAccounts, project.account)
  return account && expandHome(account.configDir, homedir())
}

/** Where that account keeps its session history. */
export function sessionsDirFor(settings: Settings, project: Project): string {
  const dir = configDirFor(settings, project)
  return dir ? join(dir, 'projects') : defaultSessionsDir()
}
