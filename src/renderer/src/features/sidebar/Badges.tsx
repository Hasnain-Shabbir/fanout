import type { ServerInfo, WorktreeGitStatus } from '@shared/types'

/** Listening dev servers of a worktree, as ONE compact pill (the port itself when there is a single server, otherwise a count)
 * so a busy worktree never crowds the row. Informational (the row's hover actions overlay that area): open/stop live in the
 * Running strip, the status bar and the worktree menu. Fixed height: never grows the row. */
export function ServerBadges({ list }: { list?: ServerInfo[] }) {
  if (!list || list.length === 0) return null
  const one = list.length === 1 ? list[0] : null
  return (
    <span className="srv" data-testid="srv-badges">
      <span
        className="srv-pill"
        data-port={one?.port}
        data-count={list.length}
        title={list.map((s) => `${s.command} (pid ${s.pid}) listening on :${s.port}`).join('\n')}
      >
        {one ? `:${one.port}` : `● ${list.length}`}
      </span>
    </span>
  )
}

/** The badges as one tooltip line (they hide while the row's hover actions show). '' when there is nothing to say. */
export function badgeSummary(g?: WorktreeGitStatus, list?: ServerInfo[]): string {
  const parts: string[] = []
  if (g?.dirty) parts.push(`${g.dirty} changed`)
  if (g?.ahead) parts.push(`${g.ahead} ahead`)
  if (g?.behind) parts.push(`${g.behind} behind`)
  if (list?.length) parts.push(list.map((s) => `:${s.port} ${s.command}`).join(', '))
  return parts.join(' · ')
}

export function GitBadges({ g }: { g?: WorktreeGitStatus }) {
  if (!g) return null
  return (
    <span className="git">
      {g.dirty > 0 && <span className="dirty" title={`${g.dirty} changed file(s)`}>±{g.dirty}</span>}
      {g.ahead > 0 && <span title={`${g.ahead} ahead of ${g.upstream ?? 'upstream'}`}>↑{g.ahead}</span>}
      {g.behind > 0 && <span title={`${g.behind} behind ${g.upstream ?? 'upstream'}`}>↓{g.behind}</span>}
    </span>
  )
}
