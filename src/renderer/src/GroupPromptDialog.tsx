import { useState } from 'react'
import type { Group, PtyStatus } from '@shared/types'

export interface PromptReq {
  group: Group
  action: 'brief' | 'implemented' | 'contract' | 'decision' | 'tell' | 'handoff'
  text: string
  /** Role of the member the text is for. */
  role: string
  /** The live session to put it in, or null when that member is not running. */
  termId: string | null
}

const TITLES: Record<PromptReq['action'], string> = {
  brief: 'Build the brief',
  implemented: 'Record what I implemented',
  contract: 'Record the API contract',
  decision: 'Record a decision (ADR)',
  tell: 'Tell the other side',
  handoff: 'Hand off to the other side'
}

/**
 * Shows the exact text a handoff button would put in a session. It is only ever typed into the input box (no Enter): the user
 * reviews it in the session and sends it themselves. Control characters and newlines are removed, so it cannot submit itself.
 */
export function GroupPromptDialog({ req, status, onClose, onInsert, onOpenGroup }: { req: PromptReq; status: PtyStatus | undefined; onClose: () => void; onInsert: (text: string) => void; onOpenGroup: () => void }) {
  const [text, setText] = useState(req.text)
  const [ack, setAck] = useState(false)
  const busy = status === 'working' || status === 'needs-input'
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  const canInsert = !!req.termId && clean !== '' && (!busy || ack)

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" data-testid="group-prompt" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()} onSubmit={(e) => { e.preventDefault(); if (canInsert) onInsert(clean) }}>
        <h3>{TITLES[req.action]}</h3>
        <div className="hint tight">
          For the <b>{req.role}</b> session of <b>{req.group.name}</b>. Nothing is sent: the text is typed into that session's input box and you press Enter yourself, after reading it there. You can edit it first.
        </div>
        <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} data-testid="group-prompt-text" autoFocus />
        {!req.termId && (
          <div className="gd-warn" data-testid="group-prompt-closed">
            The {req.role} session is not open. <button type="button" className="linkish" onClick={onOpenGroup}>Open the group</button>, then try again.
          </div>
        )}
        {req.termId && busy && (
          <label className="gd-warn">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="group-prompt-ack" /> That session is {status === 'needs-input' ? 'waiting for your answer' : 'working'} right now. Type it anyway.
          </label>
        )}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!canInsert} data-testid="group-prompt-insert">Put it in the input</button>
        </div>
      </form>
    </div>
  )
}
