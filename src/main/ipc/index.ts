import { registerChat } from './chat'
import { registerSpeech } from './speech'
import { registerCleanup } from './cleanup'
import { registerClaude } from './claude'
import { registerDiff } from './diff'
import { registerEditor } from './editor'
import { registerFiles } from './files'
import { registerSearch } from './search'
import { registerGit } from './git'
import { registerGroupFiles } from './groupFiles'
import { registerGroups } from './groups'
import { registerHooks } from './hooks'
import { registerProjects } from './projects'
import { registerPty } from './pty'
import { registerServers } from './servers'
import { registerSpaces } from './spaces'
import { registerSettings } from './settings'
import { registerUpdate } from './update'
import { registerWorkspaces } from './workspaces'

/** Every main-process IPC channel is registered from here, one file per domain, all through `handle()`. */
export function registerIpc(): void {
  registerProjects()
  registerSpaces()
  registerGit()
  registerClaude()
  registerChat()
  registerSpeech()
  registerCleanup()
  registerPty()
  registerEditor()
  registerFiles()
  registerSearch()
  registerSettings()
  registerGroups()
  registerGroupFiles()
  registerWorkspaces()
  registerDiff()
  registerServers()
  registerHooks()
  registerUpdate()
}
