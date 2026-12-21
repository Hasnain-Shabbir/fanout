import type { Project, ServerInfo, Worktree } from '@shared/types'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { errMsg } from '../../app/helpers'
import type { Term } from '../../app/types'
import { Ico } from '../../components/ui/primitives'

export function RemoveDialog({ project, wt, liveTerminals, servers, onClose, onRemoved }: {
  project: Project
  wt: Worktree
  liveTerminals: Term[]
  servers: ServerInfo[]
  onClose: () => void
  onRemoved: (warning?: string) => void
}) {
  const [deleteBranch, setDeleteBranch] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needForce, setNeedForce] = useState(false)
  const [busy, setBusy] = useState(false)

  const go = async (force: boolean) => {
    setBusy(true)
    setError(null)
    try {
      // Servers must not keep running from a deleted folder. Main re-scans and stops only pids still attributed to this worktree.
      for (const s of servers) await window.api.serverStop(project.id, wt.path, s.pid).catch(() => {})
      const r = await window.api.removeWorktree(project.id, { path: wt.path, force, deleteBranch })
      onRemoved(r.branchWarning)
    } catch (e) {
      setError(errMsg(e))
      setNeedForce(true) // git refuses dirty/locked worktrees without --force: let the user decide with the real message in view
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h3>Remove worktree</h3>
        <p><b>{wt.branch ?? wt.path}</b><br /><span className="path">{wt.path}</span></p>
        {liveTerminals.length > 0 && <p className="warn">{liveTerminals.length} open terminal(s) here will be killed (a running Claude session will be lost).</p>}
        {servers.length > 0 && <p className="warn" data-testid="remove-servers">{servers.length === 1 ? 'This server' : `These ${servers.length} servers`} will be stopped: {servers.map((s) => `:${s.port} ${s.command}`).join(', ')}.</p>}
        <label>
          <input type="checkbox" checked={deleteBranch} onChange={(e) => setDeleteBranch(e.target.checked)} /> Also delete branch (only if fully merged)
        </label>
        {error && <pre className="err">{error}</pre>}
        {needForce && <p className="warn">Force removal discards uncommitted changes in this folder.</p>}
        <div className="row">
          <button onClick={onClose} disabled={busy}>Cancel</button>
          {needForce ? (
            <button className="danger" disabled={busy} onClick={() => void go(true)}>{busy && <Ico as={RefreshCw} size={13} className="spin" />} {busy ? 'Removing…' : 'Force remove'}</button>
          ) : (
            <button className="primary" disabled={busy} onClick={() => void go(false)}>{busy && <Ico as={RefreshCw} size={13} className="spin" />} {busy ? 'Removing…' : 'Remove'}</button>
          )}
        </div>
      </div>
    </div>
  )
}
