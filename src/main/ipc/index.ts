import { registerChat } from './chat'
import { registerSpeech } from './speech'
import { registerLimits } from './limits'
import { registerCleanup } from './cleanup'
import { registerClaude } from './claude'
import { registerDiff } from './diff'
import { registerReview } from './review'
import { registerEditor } from './editor'
import { registerFiles } from './files'
import { registerFlows } from './flows'
import { registerSearch } from './search'
import { registerGit } from './git'
import { registerGroupFiles } from './groupFiles'
import { registerGroups } from './groups'
import { registerHooks } from './hooks'
import { registerProjects } from './projects'
import { registerPty } from './pty'
import { registerServers } from './servers'
import { registerSession } from './session'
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
  registerLimits()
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
  registerReview()
  registerFlows()
  registerServers()
  registerSession()
  registerHooks()
  registerUpdate()
}
