import { useEffect, useRef } from 'react'
import type { Suggestion } from '../../lib/slashMenu'

export function SlashMenu({ rows, active, onHover, onPick }: { rows: Suggestion[]; active: number; onHover: (i: number) => void; onPick: (s: Suggestion) => void }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])
  return (
    <div className="chat-menu" role="listbox" data-testid="chat-menu" ref={list}>
      {rows.map((s, i) => (
        <div
          key={s.insert}
          role="option"
          aria-selected={i === active}
          className={`chat-menu-row ${i === active ? 'on' : ''}`}
          onMouseEnter={() => onHover(i)}
          // Keeps the focus in the message box.
          onMouseDown={(e) => {
            e.preventDefault()
            onPick(s)
          }}
        >
          <b>{s.label}</b>
          <span>{s.description}</span>
        </div>
      ))}
    </div>
  )
}
