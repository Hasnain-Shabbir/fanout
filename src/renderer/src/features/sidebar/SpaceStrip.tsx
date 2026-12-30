import { LayoutGrid, Plus } from 'lucide-react'
import type { AppModel } from '../../app/model'
import { IconButton, tintAt } from '../../components/ui/primitives'
import { SpaceLogo } from '../spaces/SpaceLogo'

/** The far-left column of space logos. Only there once a space exists. */
export function SpaceStrip({ m }: { m: AppModel }) {
  const { config, view, terms, snap, selectSpace, setSpaceFor, spaceOfProject } = m
  if (config.spaces.length === 0) return null
  const waiting = terms.filter((t) => snap.pty[t.id] === 'needs-input').map((t) => spaceOfProject(t.projectId)?.id)
  return (
    <nav className="spaces" aria-label="Spaces">
      <div className="rail-drag" />
      <IconButton icon={LayoutGrid} title="All spaces" testid="space-all" on={!view} size={18} onClick={() => selectSpace(null)} />
      {config.spaces.map((s) => {
        const count = waiting.filter((id) => id === s.id).length
        return (
          <button
            key={s.id}
            type="button"
            className={`space-item ${view === s.id ? 'on' : ''}`}
            style={view === s.id ? { borderColor: tintAt(s.color).fg } : undefined}
            title={`${s.name}${count ? `: ${count} waiting for you` : ''}\nRight-click to edit`}
            aria-label={s.name}
            aria-pressed={view === s.id}
            data-testid={`space-${s.name}`}
            onClick={() => selectSpace(s.id)}
            onContextMenu={(e) => { e.preventDefault(); setSpaceFor(s) }}
          >
            <SpaceLogo space={s} />
            {count > 0 && <span className="space-badge" data-testid="space-badge">{count}</span>}
          </button>
        )
      })}
      <IconButton icon={Plus} title="New space" testid="new-space" size={16} onClick={() => setSpaceFor('new')} />
    </nav>
  )
}
