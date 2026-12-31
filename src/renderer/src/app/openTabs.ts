import type { Config, SavedTab, SessionLaunch, Worktree } from '@shared/types'
import { accountName } from '@shared/spaces'
import { errMsg } from './helpers'
import type { Term } from './types'

/**
 * Start saved tabs again (Claude tabs and chats resume their conversation). `termIdAt[i]` is the new id of saved tab i,
 * or undefined when it could not be opened; `failures` says why. With `later`, Claude tabs and chats start nothing:
 * they come back as waiting tabs (see `useWaitingTabs`).
 */
export async function openTabs(tabs: SavedTab[], config: Config, worktrees: Record<string, Worktree[]>, { later = false } = {}): Promise<{ created: Term[]; termIdAt: (string | undefined)[]; failures: string[] }> {
  const created: Term[] = []
  const termIdAt: (string | undefined)[] = []
  const failures: string[] = []
  const sessions = new Map<string, string[]>() // newest first
  const sessionsOf = async (tab: SavedTab) => {
    const key = `${tab.projectId}\n${tab.worktreePath}`
    if (!sessions.has(key)) sessions.set(key, (await window.api.listSessions(tab.projectId, tab.worktreePath).catch(() => [])).map((s) => s.id))
    return sessions.get(key)!
  }
  const claimed = new Set(tabs.map((t) => t.sessionId).filter(Boolean))

  const waiting = (tab: SavedTab, sessionId: string | undefined, base: Pick<Term, 'projectId' | 'worktreePath' | 'title'>, resume?: string): Term => ({
    ...base,
    id: `waiting-${crypto.randomUUID()}`,
    kind: tab.kind,
    groupId: tab.groupId,
    sessionId,
    launch: resume ? { mode: 'resume', id: resume } : undefined,
    waiting: { ...tab, sessionId }
  })

  const open = async (tab: SavedTab): Promise<Term | string> => {
    const p = config.projects.find((x) => x.id === tab.projectId)
    if (!p || !worktrees[tab.projectId]?.some((w) => w.path === tab.worktreePath)) return 'its worktree no longer exists'
    const base = { projectId: tab.projectId, worktreePath: tab.worktreePath, title: tab.title }
    const pty = { projectId: tab.projectId, worktreePath: tab.worktreePath, cols: 100, rows: 30 }
    if (tab.kind === 'gfiles') {
      if (!tab.groupId || !config.groups.some((g) => g.id === tab.groupId)) return 'its group no longer exists'
      return { id: `gfiles-${crypto.randomUUID()}`, kind: 'gfiles', ...base, groupId: tab.groupId }
    }
    if (tab.kind === 'diff' || tab.kind === 'reply' || tab.kind === 'files') return { id: `${tab.kind}-${crypto.randomUUID()}`, kind: tab.kind, ...base }
    if (tab.kind === 'shell') return { id: await window.api.pty.create({ ...pty, kind: 'shell' }), kind: 'shell', ...base }
    if (tab.kind === 'chat') {
      if (later) return waiting(tab, tab.sessionId, base)
      const past = tab.sessionId && (await sessionsOf(tab)).includes(tab.sessionId) ? tab.sessionId : undefined
      if (!past) return { id: await window.api.chat.start(tab.projectId, tab.worktreePath), kind: 'chat', ...base }
      const { id, items } = await window.api.chat.resume(tab.projectId, tab.worktreePath, past)
      return { id, kind: 'chat', ...base, sessionId: past, past: items }
    }
    const known = await sessionsOf(tab)
    // A "continue" tab never learned its id: it takes the newest conversation no other tab holds.
    let resume = tab.sessionId && known.includes(tab.sessionId) ? tab.sessionId : undefined
    if (!tab.sessionId) {
      resume = known.find((s) => !claimed.has(s))
      if (resume) claimed.add(resume)
    }
    // An id of its own for a new conversation, so the tab never takes another tab's later.
    if (later) return waiting(tab, resume ?? tab.sessionId ?? crypto.randomUUID(), base, resume)
    const launch: SessionLaunch = resume ? { mode: 'resume', id: resume } : { mode: 'new' }
    const newSessionId = resume ? undefined : crypto.randomUUID()
    const id = await window.api.pty.create({ ...pty, kind: 'claude', session: launch, newSessionId, groupId: tab.groupId })
    return { id, kind: 'claude', ...base, launch, groupId: tab.groupId, sessionId: resume ?? newSessionId }
  }

  for (const tab of tabs) {
    const r = await open(tab).catch((e) => errMsg(e))
    if (typeof r === 'string') {
      termIdAt.push(undefined)
      failures.push(`${tab.title}: ${r}`)
    } else {
      const p = config.projects.find((x) => x.id === tab.projectId)!
      created.push(r.kind === 'claude' || r.kind === 'shell' || r.kind === 'chat' ? { ...r, account: accountName(config.spaces, p) } : r)
      termIdAt.push(r.id)
    }
  }
  return { created, termIdAt, failures }
}
