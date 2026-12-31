import { homedir } from 'node:os'
import { accountFor, expandHome } from '../../shared/accounts'
import { WINDOW_NAME, type Block } from '../../shared/limits'
import { accountName, projectLabel } from '../../shared/spaces'
import { LimitGuard, type LimitSession } from '../limits/LimitGuard'
import { readUsage } from '../limits/readUsage'
import { playSound } from '../notify/sound'
import { cleanEnv } from '../pty/PtyManager'
import { resolveTool } from '../tools/resolve'
import { shellEnv } from '../tools/shellEnv'
import { ctx, send } from './state'

/** Account name, or null when the project is gone. */
function accountOf(projectId: string): string | null {
  const config = ctx.store.get()
  const p = config.projects.find((x) => x.id === projectId)
  return p ? (accountName(config.spaces, p) ?? '') : null
}

function session(id: string, projectId: string, path: string): LimitSession[] {
  const config = ctx.store.get()
  const p = config.projects.find((x) => x.id === projectId)
  const account = accountOf(projectId)
  return p && account !== null ? [{ id, account, label: `${projectLabel(config.spaces, p)} / ${path.split('/').pop() || path}` }] : []
}

function working(): LimitSession[] {
  return [...ctx.status.working(), ...ctx.chats.working()].flatMap((s) => session(s.id, s.projectId, s.path))
}

/** Stops the current work only: Esc in a terminal, Stop in a chat. The session stays open. */
function interrupt(id: string): void {
  if (id.startsWith('chat-')) return void ctx.chats.interrupt(id).catch(() => {})
  ctx.status.input(id)
  ctx.ptys.write(id, '\x1b')
}

// Finding it starts a login shell, too much to repeat every minute.
let claude: string | null = null

async function read(account: string): Promise<unknown> {
  const settings = ctx.store.get().settings
  const found = accountFor(settings.claudeAccounts, account || undefined)
  const binary = (claude ??= await resolveTool('claude'))
  if (!binary) throw new Error('Claude Code (claude) was not found')
  const env = cleanEnv(await shellEnv())
  if (found) env.CLAUDE_CONFIG_DIR = expandHome(found.configDir, homedir())
  const run = (await import('@anthropic-ai/claude-agent-sdk')).query
  return readUsage(run, binary, env, homedir()).catch((e) => {
    claude = null // it may have moved
    throw e
  })
}

/** A limit is money, so this is not silenced by a muted project or by looking at the app. */
function alert(account: string, block: Block, stopped: string[]): void {
  const settings = ctx.store.get().settings
  void playSound(settings.notifySounds['needs-input'])
  const resets = block.resetsAt ? ` Resets ${new Date(block.resetsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : ''
  const count = stopped.length ? `${stopped.length} session${stopped.length === 1 ? '' : 's'} stopped.` : settings.stopAtLimit ? 'New work will be stopped.' : 'Work carries on and may be billed.'
  if (!settings.notifyEnabled) return
  ctx.notifier.limit(`${WINDOW_NAME[block.window]} reached`, `${account ? `${account}: ` : ''}${count}${resets}`)
}

export function createLimitGuard(): LimitGuard {
  return new LimitGuard({ read, working, interrupt, alert, stopEnabled: () => ctx.store.get().settings.stopAtLimit, onState: (s) => send('limits:update', s) })
}
