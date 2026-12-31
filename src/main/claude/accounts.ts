import { homedir } from 'node:os'
import { join } from 'node:path'
import { accountFor, expandHome } from '../../shared/accounts'
import { accountName } from '../../shared/spaces'
import type { Config, Project } from '../../shared/types'
import { defaultSessionsDir } from './sessions'

/** The `CLAUDE_CONFIG_DIR` for a project's terminals, or undefined for the default login. Read from config in main only. */
export function configDirFor(config: Config, project: Project): string | undefined {
  const account = accountFor(config.settings.claudeAccounts, accountName(config.spaces, project))
  return account && expandHome(account.configDir, homedir())
}

/** Where that account keeps its session history. */
export function sessionsDirFor(config: Config, project: Project): string {
  const dir = configDirFor(config, project)
  return dir ? join(dir, 'projects') : defaultSessionsDir()
}
