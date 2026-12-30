import { STATUS_LABEL } from '../../../shared/statusRank'
import type { PtyStatus, ServerInfo } from '../../../shared/types'

/**
 * Why closing this tab needs a confirm, or null to close at once. A live Claude or shell tab can take servers it
 * started down with it (they die with the pty), so any server running in that worktree is named. Pure.
 */
export function closeWarning(t: { kind: string; title: string }, status: PtyStatus | undefined, servers: ServerInfo[]): string | null {
  if ((t.kind !== 'claude' && t.kind !== 'shell' && t.kind !== 'chat') || status === 'exited') return null
  const parts: string[] = []
  if (t.kind !== 'shell' && (status === 'working' || status === 'needs-input')) parts.push(`"${t.title}" looks ${STATUS_LABEL[status]}; closing ends the session.`)
  // A chat's servers are not its own to stop.
  if (servers.length && t.kind !== 'chat') {
    const ports = servers.map((s) => `:${s.port} ${s.command}`).join(', ')
    parts.push(`${servers.length === 1 ? 'A server is' : `${servers.length} servers are`} running in this worktree (${ports}). If this tab started it, closing the tab stops it.`)
  }
  return parts.length ? `${parts.join('\n\n')}\n\nClose the tab?` : null
}
