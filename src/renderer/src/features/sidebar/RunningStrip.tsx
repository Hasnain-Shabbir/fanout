import type { ServerInfo } from '@shared/types'
import { ChevronDown, ChevronRight, Square } from 'lucide-react'
import { useState } from 'react'
import { Ico } from '../../components/ui/primitives'

export interface RunningRow {
  projectId: string
  path: string
  label: string
  server: ServerInfo
}

/** Sidebar strip with every running dev server and its worktree, each with a Stop button. Reads the servers the git poll
 * already collected (no timer, no extra scan). Stop goes through the same checked `servers:stop` as the menu. */
export function RunningStrip({ rows, onStop }: { rows: RunningRow[]; onStop: (r: RunningRow) => void }) {
  const [open, setOpen] = useState(true)
  if (rows.length === 0) return null
  return (
    <div className="run-strip" data-testid="running-strip">
      <button type="button" className="run-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Ico as={open ? ChevronDown : ChevronRight} size={12} />
        <span>Running ({rows.length})</span>
      </button>
      {open && (
        <div className="run-list">
          {rows.map((r) => (
            <div key={`${r.projectId}:${r.path}:${r.server.pid}:${r.server.port}`} className="run-row" data-port={r.server.port}>
              <span className="run-port">:{r.server.port}</span>
              <span className="run-where" title={`${r.server.command} · ${r.label}`}>{r.label}</span>
              <button type="button" className="run-stop" title={`Stop ${r.server.command} (:${r.server.port})`} aria-label={`Stop ${r.server.command} on port ${r.server.port}`} data-testid={`run-stop-${r.server.port}`} onClick={() => onStop(r)}>
                <Ico as={Square} size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
