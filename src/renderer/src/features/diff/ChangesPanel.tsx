import { useCallback, useEffect, useRef, useState } from 'react'
import type { DiffMode, DiffSummary } from '@shared/types'
import { RefreshCw } from 'lucide-react'
import { errMsg } from '../../app/helpers'
import { FileTypeIcon } from '../../components/ui/MaterialIcon'
import { Ico, StatusBadge } from '../../components/ui/primitives'

interface Props {
  projectId: string
  worktreePath: string
  refreshKey: string
  onOpen: (path: string, mode: DiffMode) => void
}

/** Changed files of one worktree in the sidebar; a click opens that file's diff. Read-only, no timers. */
export function ChangesPanel({ projectId, worktreePath, refreshKey, onOpen }: Props) {
  const [mode, setMode] = useState<DiffMode>('changes')
  const [summary, setSummary] = useState<DiffSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    try {
      const s = await window.api.diffSummary(projectId, worktreePath, mode)
      if (my !== seq.current) return
      setSummary(s)
      setError(null)
    } catch (e) {
      if (my !== seq.current) return
      setSummary(null)
      setError(errMsg(e))
    }
  }, [projectId, worktreePath, mode])

  useEffect(() => {
    void load()
  }, [load, refreshKey])
  useEffect(() => window.api.onFocus(() => void load()), [load])

  return (
    <div className="changes-panel" data-testid="changes-panel">
      <div className="cp-bar">
        <div className="seg" role="group" aria-label="What to compare">
          <button type="button" className={mode === 'changes' ? 'on' : ''} data-testid="cp-mode-changes" onClick={() => setMode('changes')}>Uncommitted</button>
          <button type="button" className={mode === 'branch' ? 'on' : ''} data-testid="cp-mode-branch" onClick={() => setMode('branch')}>Branch vs base</button>
        </div>
        <button type="button" className="ibtn" title="Refresh" data-testid="cp-refresh" onClick={() => void load()}><Ico as={RefreshCw} size={14} /></button>
      </div>
      <div className="cp-list">
        {error && <pre className="err">{error}</pre>}
        {summary?.files.length === 0 && <div className="hint">{mode === 'changes' ? 'No uncommitted changes.' : 'Nothing differs from the base branch.'}</div>}
        {summary?.files.map((f) => {
          const slash = f.path.lastIndexOf('/')
          return (
            <div key={f.path} className={`diff-file ${f.path === selected ? 'sel' : ''}`} data-testid={`cp-file-${f.path}`} title={f.oldPath ? `${f.oldPath} → ${f.path}` : f.path} onClick={() => { setSelected(f.path); onOpen(f.path, mode) }}>
              <FileTypeIcon name={f.path.slice(slash + 1)} size={16} />
              <span className="dname">
                <span className="dbase">{f.path.slice(slash + 1)}</span>
                <span className="ddir">{slash > 0 ? f.path.slice(0, slash) : ''}</span>
              </span>
              <StatusBadge status={f.status} />
            </div>
          )
        })}
        {summary?.truncated && <div className="hint">Showing the first files only.</div>}
      </div>
    </div>
  )
}
