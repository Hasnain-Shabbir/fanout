import { MAX_PROMPT_CHARS, type ChatMode } from '@shared/chat'
import { ArrowUp, Square } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Ico } from '../../components/ui/primitives'

const MODE_LABEL: Record<ChatMode, string> = { default: 'Ask before edits', acceptEdits: 'Edit automatically', plan: 'Plan mode' }

export function Composer({ account, mode, working, ended, focused, onMode, onSend, onStop }: {
  account: ReactNode
  mode: ChatMode
  working: boolean
  ended: boolean
  focused: boolean
  onMode: (m: ChatMode) => void
  /** Resolves false when the message was not accepted, so the draft stays. */
  onSend: (text: string) => Promise<boolean>
  onStop: () => void
}) {
  const [draft, setDraft] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (focused) box.current?.focus()
  }, [focused])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [draft])
  const send = async () => {
    const text = draft.trim()
    if (!text || ended) return
    setDraft('')
    if (!(await onSend(text))) setDraft((d) => d || text)
  }
  return (
    <div className="chat-composer">
      <textarea
        ref={box}
        rows={1}
        value={draft}
        disabled={ended}
        maxLength={MAX_PROMPT_CHARS}
        data-testid="chat-input"
        aria-label="Message Claude"
        placeholder={ended ? 'This chat has ended.' : 'Message Claude (Enter to send, Shift+Enter for a new line)'}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && working) onStop()
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
          e.preventDefault()
          void send()
        }}
      />
      <div className="chat-composer-row">
        <select value={mode} disabled={ended} aria-label="Permission mode" data-testid="chat-mode" onChange={(e) => onMode(e.target.value as ChatMode)}>
          {Object.entries(MODE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {account}
        <span className="spacer" />
        {working && (
          <button type="button" className="chat-send" title="Stop (Esc)" aria-label="Stop" data-testid="chat-stop" onClick={onStop}>
            <Ico as={Square} size={12} />
          </button>
        )}
        <button type="button" className="chat-send primary" title="Send (Enter)" aria-label="Send" data-testid="chat-send" disabled={ended || !draft.trim()} onClick={() => void send()}>
          <Ico as={ArrowUp} size={14} />
        </button>
      </div>
    </div>
  )
}
