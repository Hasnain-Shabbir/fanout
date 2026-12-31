import type { Settings, StatusSnapshot } from '@shared/types'
import { BookOpenText, Columns2, Ellipsis, FolderTree, GitCompare, ListChecks, MessagesSquare, Rows2, Sparkles, SquareTerminal, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { COMPACT_PANE_PX, DRAG_MIME, Dot, KIND_LABEL, kindIcon } from '../../app/helpers'
import type { Term } from '../../app/types'
import { AccountBadge } from '../../components/ui/AccountBadge'
import { Ico, IconButton } from '../../components/ui/primitives'
import type { MenuItem } from '../../components/ui/primitives'
import type { Dir } from '../../lib/panes'

/** One pane's strip: a horizontally scrollable row of tabs (Claude sessions and shells) plus the pane's own actions. */
export function PaneHead({ paneId, tabs, activeId, focused, multi, mixed, settings, snap, exits, wtLabel, spaceColor, onActivate, onClose, onRename, onNew, onChat, onDiff, onReview, onReply, onFiles, onSplit, onClosePane, onFocus, onDragTab, onDragEnd, onMoveTab, popup }: {
  paneId: string
  tabs: Term[]
  activeId: string | undefined
  focused: boolean
  multi: boolean
  mixed: boolean
  settings: Settings
  snap: StatusSnapshot
  exits: Record<string, number>
  wtLabel: (t: Term) => string
  /** Colour of the space a tab belongs to, if any. */
  spaceColor: (t: Term) => string | undefined
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onRename: (id: string) => void
  onNew: (kind: 'claude' | 'shell') => void
  onChat: () => void
  onDiff: () => void
  onReview: () => void
  onReply: () => void
  onFiles: () => void
  onSplit: (dir: Dir) => void
  onClosePane: () => void
  onFocus: () => void
  onDragTab: (id: string) => void
  onDragEnd: () => void
  onMoveTab: (termId: string, index: number) => void
  popup: (e: React.MouseEvent<HTMLElement>, items: MenuItem[]) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  // A narrow pane (split windows, half-screen) keeps only New Claude, a ⋯ menu and Close, so the tabs keep their room.
  const headRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const el = headRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setCompact(el.clientWidth < COMPACT_PANE_PX))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Where a dragged tab would land: before/after the tab under the pointer.
  const [slot, setSlot] = useState<{ index: number; id: string; after: boolean } | null>(null)
  const dragged = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(DRAG_MIME)
    return id && !id.startsWith('wt:') ? id : null
  }
  const dropAt = (e: React.DragEvent, index: number) => {
    const id = dragged(e)
    setSlot(null)
    if (!id) return
    e.preventDefault()
    e.stopPropagation()
    onMoveTab(id, index)
  }
  useEffect(() => {
    strip.current?.querySelector('.tab.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [activeId, tabs.length])
  return (
    <div ref={headRef} className={`pane-head ${focused && multi ? 'cur' : ''} ${compact ? 'compact' : ''}`} data-testid="pane-head" data-pane={paneId} data-current={focused} onMouseDown={onFocus}>
      <div
        className="tabs"
        ref={strip}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move' } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(null) }}
        onDrop={(e) => dropAt(e, tabs.length)}
        onWheel={(e) => {
          if (e.deltaX === 0 && strip.current) strip.current.scrollLeft += e.deltaY
        }}
      >
        {tabs.map((t, ti) => {
          const ts = snap.pty[t.id]
          const isActive = t.id === activeId
          return (
            <div
              key={t.id}
              style={spaceColor(t) ? { boxShadow: `inset 0 -2px 0 ${spaceColor(t)}` } : undefined}
              className={`tab ${t.kind} ${isActive ? 'active' : ''} ${t.waiting ? 'waiting' : ''} ${slot?.id === t.id ? (slot.after ? 'drop-after' : 'drop-before') : ''}`}
              data-kind={t.kind}
              data-ended={exits[t.id] !== undefined}
              title={`${wtLabel(t)} · ${KIND_LABEL[t.kind]}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_MIME, t.id)
                e.dataTransfer.effectAllowed = 'move'
                onDragTab(t.id)
              }}
              onDragEnd={() => { setSlot(null); onDragEnd() }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_MIME)) return
                e.preventDefault()
                e.stopPropagation()
                const r = e.currentTarget.getBoundingClientRect()
                const after = e.clientX > r.left + r.width / 2
                setSlot((s) => (s?.id === t.id && s.after === after ? s : { index: after ? ti + 1 : ti, id: t.id, after }))
              }}
              onDrop={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                dropAt(e, e.clientX > r.left + r.width / 2 ? ti + 1 : ti)
              }}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && onClose(t.id)}
              onClick={() => onActivate(t.id)}
              onDoubleClick={() => onRename(t.id)}
            >
              <Ico as={kindIcon(t.kind)} size={13} filled={isActive} className="tab-ico" />
              {t.waiting && <span className="dot waiting" title="Starts when you open it" />}
              {ts && <Dot status={ts} shell={t.kind === 'shell'} />}
              {mixed && <span className="tab-wt">{wtLabel(t)}</span>}
              <span className="tab-title">{t.title}</span>
              {(t.kind === 'claude' || t.kind === 'shell' || t.kind === 'chat') && <AccountBadge settings={settings} account={t.account} />}
              {snap.hooked?.[t.id] && <span className="hk" title="Status from Claude Code hooks (not output heuristics)" data-testid="hooked">●</span>}
              <button type="button" className="tab-x" title="Close tab" aria-label="Close tab" onClick={(e) => { e.stopPropagation(); onClose(t.id) }}>
                <Ico as={X} size={12} strokeWidth={2.2} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="pane-actions">
        <IconButton icon={Sparkles} title="New Claude session in this pane (⇧⌘T)" testid="new-claude" onClick={() => onNew('claude')} />
        {compact ? (
          <IconButton
            icon={Ellipsis}
            title="More: chat, shell, changes, review, reply, files, split"
            testid="pane-more"
            onClick={(e) => popup(e, [
              { label: 'New chat', icon: MessagesSquare, testid: 'pm-chat', onClick: onChat },
              { label: 'New shell', icon: SquareTerminal, hint: '⌘T', testid: 'pm-shell', onClick: () => onNew('shell') },
              { label: 'View changes', icon: GitCompare, hint: '⇧⌘D', testid: 'pm-diff', onClick: onDiff },
              { label: 'Review changes', icon: ListChecks, hint: '⇧⌘R', testid: 'pm-review', onClick: onReview },
              { label: 'Latest reply', icon: BookOpenText, testid: 'pm-reply', onClick: onReply },
              { label: 'Files', icon: FolderTree, testid: 'pm-files', onClick: onFiles },
              { sep: true },
              { label: 'Split right', icon: Columns2, hint: '⌘\\', testid: 'pm-split-right', onClick: () => onSplit('row') },
              { label: 'Split down', icon: Rows2, hint: '⇧⌘\\', testid: 'pm-split-down', onClick: () => onSplit('col') }
            ])}
          />
        ) : (
          <>
        <IconButton icon={MessagesSquare} title="New chat with Claude in this pane" testid="new-chat" onClick={onChat} />
        <IconButton icon={SquareTerminal} title="New shell in this pane (⌘T)" testid="new-shell" onClick={() => onNew('shell')} />
        <IconButton icon={GitCompare} title="View this worktree's changes (⇧⌘D)" testid="open-diff" onClick={onDiff} />
        <IconButton icon={ListChecks} title="Review the changes, nothing else on screen (⇧⌘R)" testid="open-review" onClick={onReview} />
        <IconButton icon={BookOpenText} title="Read the latest Claude reply as formatted text" testid="open-reply" onClick={onReply} />
        <IconButton icon={FolderTree} title="Browse the files of this worktree" testid="open-files" onClick={onFiles} />
        <span className="sep" />
        <IconButton icon={Columns2} title="Split right (⌘\)" testid="split-right" onClick={() => onSplit('row')} />
        <IconButton icon={Rows2} title="Split down (⇧⌘\)" testid="split-down" onClick={() => onSplit('col')} />
          </>
        )}
        {multi && <IconButton icon={X} title="Close pane (its tabs move to the neighbour; nothing is killed)" testid="pane-close" onClick={onClosePane} />}
      </div>
    </div>
  )
}
