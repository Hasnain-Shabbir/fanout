import type { Project } from '@shared/types'
import { useState } from 'react'

export function GroupDialog({ project, groups, onClose, onSave }: { project: Project; groups: string[]; onClose: () => void; onSave: (group: string | null) => void }) {
  const [g, setG] = useState(project.group ?? '')
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(g.trim() || null) }}>
        <h3>Group for {project.name}</h3>
        <label>Group name (empty = ungrouped)
          <input autoFocus list="group-options" value={g} onChange={(e) => setG(e.target.value)} placeholder="SaaS setup" />
          <datalist id="group-options">{groups.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary">Save</button>
        </div>
      </form>
    </div>
  )
}
