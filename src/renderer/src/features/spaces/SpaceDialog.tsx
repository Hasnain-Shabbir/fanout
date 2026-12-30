import { SPACE_COLORS, spaceOf, type Space } from '@shared/spaces'
import type { Config } from '@shared/types'
import { useState } from 'react'
import { tintAt } from '../../components/ui/primitives'
import { SpaceLogo } from './SpaceLogo'

export function SpaceDialog({ space, config, onClose, onSaved, onRemoved, onError }: {
  space: Space | null
  config: Config
  onClose: () => void
  onSaved: (id: string) => void
  onRemoved: () => void
  onError: (e: unknown) => void
}) {
  const accounts = config.settings.claudeAccounts
  const [name, setName] = useState(space?.name ?? '')
  const [color, setColor] = useState(space?.color ?? config.spaces.length % SPACE_COLORS)
  const [picture, setPicture] = useState(space?.picture ?? null)
  const [account, setAccount] = useState(accounts.some((a) => a.name === space?.account) ? space!.account! : '')
  const [projects, setProjects] = useState(() => config.projects.filter((p) => space && p.spaceId === space.id).map((p) => p.id))

  const save = async () => {
    try {
      onSaved(await window.api.saveSpace(space?.id ?? null, { name, color, picture, account: account || null }, projects))
    } catch (e) {
      onError(e)
    }
  }
  const remove = async () => {
    if (!space || !window.confirm(`Delete the space “${space.name}”? Its projects stay in Fanout, outside any space.`)) return
    try {
      await window.api.removeSpace(space.id)
      onRemoved()
    } catch (e) {
      onError(e)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" data-testid="space-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()} onSubmit={(e) => { e.preventDefault(); if (name.trim()) void save() }}>
        <h3>{space ? 'Edit space' : 'New space'}</h3>
        <label>Name
          <input autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Personal" data-testid="space-name" />
        </label>
        <div className="space-look">
          <SpaceLogo space={{ name: name || '?', color, picture: picture ?? undefined }} />
          {Array.from({ length: SPACE_COLORS }, (_, i) => (
            <button key={i} type="button" className={`swatch ${i === color ? 'on' : ''}`} style={{ background: tintAt(i).fg }} aria-label={`Colour ${i + 1}`} aria-pressed={i === color} onClick={() => setColor(i)} />
          ))}
          <span className="grow" />
          <button type="button" onClick={() => void window.api.pickSpacePicture().then((p) => p && setPicture(p)).catch(onError)}>Picture…</button>
          {picture && <button type="button" onClick={() => setPicture(null)}>Use letter</button>}
        </div>
        <label>Claude account
          <select value={account} onChange={(e) => setAccount(e.target.value)} data-testid="space-account">
            <option value="">{config.settings.defaultAccountName} (default)</option>
            {accounts.map((a) => <option key={a.name} value={a.name}>{a.name} ({a.configDir})</option>)}
          </select>
        </label>
        <div className="hint tight">Every project in this space signs in with it. Running terminals keep theirs. Add accounts under Settings, Claude.</div>
        <fieldset className="space-projects">
          <legend>Projects</legend>
          {config.projects.length === 0 && <div className="hint">No projects yet.</div>}
          {config.projects.map((p) => {
            const other = spaceOf(config.spaces, p)
            return (
              <label key={p.id} className="check">
                <input type="checkbox" data-testid={`space-project-${p.name}`} checked={projects.includes(p.id)} onChange={(e) => setProjects((ids) => (e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id)))} />
                <span>{p.name}</span>
                {other && other.id !== space?.id && <em>in {other.name}</em>}
              </label>
            )
          })}
        </fieldset>
        <div className="row">
          {space && <button type="button" className="danger" data-testid="space-delete" onClick={() => void remove()}>Delete space</button>}
          <span className="grow" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" data-testid="space-save" disabled={!name.trim()}>Save</button>
        </div>
      </form>
    </div>
  )
}
