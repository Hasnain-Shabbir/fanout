import type { CleanupList, CleanupOutcome, CleanupRow } from '@shared/cleanup'
import type { Config, ServerInfo } from '@shared/types'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errMsg } from '../../app/helpers'
import type { Term } from '../../app/types'
import { Ico, IconButton } from '../../components/ui/primitives'
import { worktreeLabel } from '../../lib/names'
import { timeAgo } from '../../lib/time'
import { CleanupConfirm } from './CleanupConfirm'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function CleanupDialog({ config, terms, servers, onClose, onRemoved }: {
  config: Config
  terms: Term[]
  servers: Record<string, Record<string, ServerInfo[]>>
  onClose: () => void
  onRemoved: (removed: { projectId: string; path: string }[]) => void
}) {
  const [list, setList] = useState<CleanupList | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [deleteBranch, setDeleteBranch] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<string[]>([])

  const load = () => {
    setList(null)
    setPicked(new Set())
    setConfirming(false)
    window.api.cleanupList().then(setList, (e) => setList({ rows: [], errors: [errMsg(e)] }))
  }
  useEffect(load, [])
  // On the window: the focused button disappears between the steps, and Esc must still work.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [busy, onClose])

  const project = (r: CleanupRow) => config.projects.find((p) => p.id === r.projectId)
  const label = (r: CleanupRow) => {
    const p = project(r)
    return p ? `${p.name} / ${worktreeLabel(p, r)}` : r.path
  }
  const tabs = (r: CleanupRow) => terms.filter((t) => t.projectId === r.projectId && t.worktreePath === r.path && (t.kind === 'claude' || t.kind === 'shell' || t.kind === 'chat'))
  const serversOf = (r: CleanupRow) => servers[r.projectId]?.[r.path] ?? []
  const running = (r: CleanupRow) => [tabs(r).length ? plural(tabs(r).length, 'open session') : '', serversOf(r).length ? plural(serversOf(r).length, 'server') : ''].filter(Boolean).join(' and ')

  const rows = list?.rows ?? []
  const selectable = rows.filter((r) => !r.locked)
  const chosen = rows.filter((r) => picked.has(r.path))
  const toggle = (path: string) => setPicked((s) => {
    const next = new Set(s)
    if (!next.delete(path)) next.add(path)
    return next
  })

  const remove = async () => {
    setBusy(true)
    try {
      // Servers must not keep running from a deleted folder.
      for (const r of chosen) for (const s of serversOf(r)) await window.api.serverStop(r.projectId, r.path, s.pid).catch(() => {})
      const outcomes: CleanupOutcome[] = await window.api.cleanupRemove(chosen.map(({ projectId, path, token }) => ({ projectId, path, token })), deleteBranch)
      const gone = chosen.filter((r) => outcomes.some((o) => o.path === r.path && o.removed))
      onRemoved(gone.map(({ projectId, path }) => ({ projectId, path })))
      setNotes([
        `Removed ${plural(gone.length, 'worktree')}.`,
        ...outcomes.flatMap((o) => (o.error ? [`Not removed, ${o.path}: ${o.error}`] : o.branchWarning ? [o.branchWarning] : []))
      ])
      load()
    } catch (e) {
      setNotes([errMsg(e)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal cleanup" data-testid="cleanup-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cl-head">
          <h3>{confirming ? `Remove ${plural(chosen.length, 'worktree')}?` : 'Clean up worktrees'}</h3>
          {!confirming && <IconButton icon={RefreshCw} size={13} title="Read the worktrees again" onClick={() => { setNotes([]); load() }} />}
        </div>
        {notes.length > 0 && <div className="cl-notes" data-testid="cleanup-notes">{notes.map((n, i) => <div key={i}>{n}</div>)}</div>}
        {confirming ? (
          <>
            <p className="warn">The folders are deleted for good, not moved to the Trash.</p>
            <CleanupConfirm rows={chosen} label={label} running={running} />
          </>
        ) : (
          <div className="cl-list">
            {!list && <div className="hint">Reading every worktree…</div>}
            {list && !rows.length && <div className="hint">No worktrees besides the main checkouts.</div>}
            {list?.errors.map((e) => <div key={e} className="err-text">{e}</div>)}
            {rows.map((r) => (
              <label key={r.path} className={`cl-row ${r.locked ? 'locked' : ''}`} data-testid="cleanup-row" data-branch={r.branch ?? ''} title={r.path}>
                <input type="checkbox" disabled={r.locked} checked={picked.has(r.path)} onChange={() => toggle(r.path)} />
                <span className="cl-name">{label(r)}</span>
                <span className="cl-facts">
                  {r.locked && <b>locked</b>}
                  {r.changed.count > 0 && <b className="warn">{r.changed.count} changed</b>}
                  {r.untracked.count > 0 && <b className="warn">{r.untracked.count} untracked</b>}
                  {r.ignored.count > 0 && <b>{r.ignored.count} ignored</b>}
                  {r.unpushed > 0 && <b>{r.unpushed} {r.hasRemote ? 'not pushed' : 'not in main'}</b>}
                  {running(r) && <b className="warn">{running(r)}</b>}
                  <span>{r.lastUsedMs ? timeAgo(r.lastUsedMs) : ''}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <label className="cl-branch">
          <input type="checkbox" checked={deleteBranch} disabled={busy} data-testid="cleanup-branches" onChange={(e) => setDeleteBranch(e.target.checked)} /> Also delete their branches (only if fully merged)
        </label>
        <div className="row">
          {!confirming && (
            <button type="button" className="cl-all" disabled={!selectable.length} data-testid="cleanup-all" onClick={() => setPicked(new Set(chosen.length === selectable.length ? [] : selectable.map((r) => r.path)))}>
              {chosen.length && chosen.length === selectable.length ? 'Select none' : 'Select all'}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => (confirming ? setConfirming(false) : onClose())}>{confirming ? 'Back' : 'Close'}</button>
          {confirming ? (
            <button key="delete" type="button" className="danger" disabled={busy || !chosen.length} data-testid="cleanup-delete" onClick={() => void remove()}>
              {busy && <Ico as={RefreshCw} size={13} className="spin" />} {busy ? 'Removing…' : `Delete ${plural(chosen.length, 'worktree')}`}
            </button>
          ) : (
            <button key="review" type="button" className="primary" disabled={!chosen.length} data-testid="cleanup-review" onClick={() => { setNotes([]); setConfirming(true) }}>Remove {chosen.length || ''}…</button>
          )}
        </div>
      </div>
    </div>
  )
}
