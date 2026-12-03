import { useState } from 'react'
import type { RenameReq } from '../../app/types'

export function RenameDialog({ req, onClose }: { req: RenameReq; onClose: () => void }) {
  const [v, setV] = useState(req.initial)
  const empty = !v.trim()
  const done = (val: string | null) => {
    onClose()
    void req.save(val)
  }
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" data-testid="rename-dialog" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (!empty || !req.required) done(v.trim() || null) }}>
        <h3>{req.title}</h3>
        <input autoFocus data-testid="rename-input" maxLength={60} value={v} placeholder={req.placeholder} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value)} />
        {!req.required && <div className="hint">Leave empty to go back to the original name.</div>}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={empty && req.required}>Save</button>
        </div>
      </form>
    </div>
  )
}
