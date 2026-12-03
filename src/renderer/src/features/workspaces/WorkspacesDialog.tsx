import { useState } from 'react'
import { Bookmark, Trash2 } from 'lucide-react'
import type { SavedWorkspace } from '@shared/types'
import { Ico } from '../../components/ui/primitives'
import { timeAgo } from '../../lib/time'

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const countPanes = (w: SavedWorkspace) => Object.keys(w.panes).length

/**
 * Saved workspaces: the open tabs, the split layout, which projects are expanded, the sidebar width and the theme. Opening one
 * starts each tab again (Claude tabs resume their conversation when it still exists). Nothing here runs a command.
 */
export function WorkspacesDialog({ workspaces, openTabs, onSave, onOpen, onDelete, onClose }: {
  workspaces: SavedWorkspace[]
  openTabs: number
  onSave: (name: string) => Promise<void>
  onOpen: (w: SavedWorkspace) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const replacing = workspaces.find((w) => w.name.toLowerCase() === name.trim().toLowerCase())

  const run = async (key: string, f: () => Promise<void>) => {
    setBusy(key)
    setError(null)
    try {
      await f()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal ws-modal" data-testid="workspaces-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3><Ico as={Bookmark} size={16} /> Workspaces</h3>
        <p className="dim">Save this screen (open tabs, splits, expanded projects, sidebar width and theme) and open it again later. Claude tabs resume their conversation.</p>
        <form className="ws-save" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run('save', async () => { await onSave(name.trim()); setName('') }) }}>
          <input autoFocus value={name} maxLength={60} placeholder="Name, e.g. Billing feature" onChange={(e) => setName(e.target.value)} data-testid="ws-name" />
          <button type="submit" className="primary" disabled={!name.trim() || openTabs === 0 || busy !== null} data-testid="ws-save">
            {replacing ? 'Replace' : 'Save current'}
          </button>
        </form>
        {openTabs === 0 && <div className="hint tight">Nothing is open yet, so there is nothing to save.</div>}
        {workspaces.length === 0 ? (
          <p className="dim" data-testid="ws-empty">No saved workspaces yet.</p>
        ) : (
          <div className="ws-list">
            {workspaces.map((w) => (
              <div className="ws-row" key={w.id} data-testid="ws-row" data-name={w.name}>
                <div className="ws-main">
                  <span className="ws-name">{w.name}</span>
                  <span className="ws-meta">{w.tabs.length} tab{w.tabs.length === 1 ? '' : 's'} · {countPanes(w)} pane{countPanes(w) === 1 ? '' : 's'} · {timeAgo(w.savedAt)}</span>
                </div>
                <button type="button" disabled={busy !== null} data-testid="ws-open" onClick={() => void run(w.id, () => onOpen(w))}>{busy === w.id ? 'Opening…' : 'Open'}</button>
                <button type="button" className="ibtn" title="Delete this workspace" disabled={busy !== null} data-testid="ws-delete" onClick={() => { if (window.confirm(`Delete the workspace “${w.name}”?`)) void run(w.id, () => onDelete(w.id)) }}>
                  <Ico as={Trash2} size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        {error && <pre className="err">{error}</pre>}
        <div className="row"><button type="button" onClick={onClose}>Close</button></div>
      </div>
    </div>
  )
}

