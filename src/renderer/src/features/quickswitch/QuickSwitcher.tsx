import type { Config, Project, StatusSnapshot, Worktree, WorktreeGitStatus } from '@shared/types'
import { useEffect, useMemo, useState } from 'react'
import { Dot, STATUS_LABEL, keyOf } from '../../app/helpers'
import { fuzzyRank } from '../../lib/fuzzy'
import { worktreeLabel } from '../../lib/names'
import { GitBadges } from '../sidebar/Badges'

export function QuickSwitcher({ config, worktrees, snap, gitStatus, onClose, onPick }: {
  config: Config
  worktrees: Record<string, Worktree[]>
  snap: StatusSnapshot
  gitStatus: Record<string, Record<string, WorktreeGitStatus>>
  onClose: () => void
  onPick: (p: Project, wt: Worktree) => void
}) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const items = useMemo(() => {
    const all = config.projects.flatMap((p) => (worktrees[p.id] ?? []).map((wt) => ({ p, wt, text: `${p.name} / ${worktreeLabel(p, wt)}${p.worktreeNames?.[wt.path] && wt.branch ? ` (${wt.branch})` : ''}` })))
    // Empty query: things that need you first.
    const rank = (i: (typeof all)[number]) => (snap.worktree[keyOf({ projectId: i.p.id, path: i.wt.path })] === 'needs-input' ? 0 : 1)
    return q.trim() ? fuzzyRank(all, q, (i) => i.text) : [...all].sort((a, b) => rank(a) - rank(b))
  }, [q, config.projects, worktrees, snap.worktree])
  useEffect(() => setIdx(0), [q])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); onPick(items[idx].p, items[idx].wt) }
  }

  return (
    <div className="modal-bg switcher-bg" onMouseDown={onClose}>
      <div className="switcher" data-testid="switcher" onMouseDown={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder="Switch to worktree…" />
        <div className="switcher-list">
          {items.length === 0 && <div className="hint">No matching worktree.</div>}
          {items.slice(0, 50).map((i, n) => {
            const st = snap.worktree[keyOf({ projectId: i.p.id, path: i.wt.path })]
            return (
              <div key={`${i.p.id}${i.wt.path}`} className={`switcher-row ${n === idx ? 'sel' : ''}`} onMouseEnter={() => setIdx(n)} onClick={() => onPick(i.p, i.wt)}>
                <Dot status={st} />
                <span className="wt-name">{i.text}</span>
                <GitBadges g={gitStatus[i.p.id]?.[i.wt.path]} />
                {st && st !== 'idle' && <span className={`st st-${st}`}>{STATUS_LABEL[st]}</span>}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
