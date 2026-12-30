import type { ChatState } from '../../../shared/chat'
import type { PtyStatus, StatusSnapshot } from '../../../shared/types'

/** A chat has no pty, so its status comes from the conversation itself. */
export const chatStatusOf = (s: ChatState): PtyStatus => (s.requests.length ? 'needs-input' : s.state === 'working' ? 'working' : s.state === 'ended' ? 'exited' : 'idle')

const RANK: Record<PtyStatus, number> = { 'needs-input': 3, working: 2, idle: 1, exited: 0 }

/** The status snapshot from main plus the open chat tabs, so tabs and worktree rows show them like terminals. Pure. */
export function withChatStatus(snap: StatusSnapshot, chats: Record<string, PtyStatus>, terms: readonly { id: string; projectId: string; worktreePath: string }[]): StatusSnapshot {
  const open = terms.filter((t) => chats[t.id])
  if (!open.length) return snap
  const pty = { ...snap.pty }
  const worktree = { ...snap.worktree }
  for (const t of open) {
    const status = chats[t.id]
    pty[t.id] = status
    const key = `${t.projectId}::${t.worktreePath}`
    if (worktree[key] === undefined || RANK[status] > RANK[worktree[key]]) worktree[key] = status
  }
  return { ...snap, pty, worktree }
}
