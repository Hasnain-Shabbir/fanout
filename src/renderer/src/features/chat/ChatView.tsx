import type { ChatItem } from '@shared/chat'
import type { ChatImage } from '@shared/chatImages'
import type { PtyStatus } from '@shared/types'
import { History, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Ico } from '../../components/ui/primitives'
import { chatStatusOf } from '../../lib/chatStatus'
import { ChatEntry } from './ChatItems'
import { ChatRequestCard } from './ChatRequestCard'
import { ChatWorking } from './ChatWorking'
import { Composer } from './Composer'
import { ImageViewer } from './ImageViewer'
import { useAttachments } from './useAttachments'
import { useChat } from './useChat'

interface Props {
  chatId: string
  /** What was said before, and the session, for a chat opened from History. */
  past?: ChatItem[]
  sessionId?: string
  onSession: (sessionId: string | undefined) => void
  onHistory: (e: MouseEvent<HTMLElement>) => void
  account: ReactNode
  visible: boolean
  focused: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
  onStatus: (status: PtyStatus) => void
  /** A turn finished, so files have probably changed. */
  onTurnEnd: () => void
  onContinueInTerminal: (sessionId: string) => void
}

/** A Claude conversation run through the Agent SDK. Kept mounted while its tab exists: the messages live here. */
export function ChatView({ chatId, past, sessionId, onSession, onHistory, account, visible, focused, rect, onFocusPane, onError, onStatus, onTurnEnd, onContinueInTerminal }: Props) {
  const { chat, mode, changeMode, loadMenu, send, stop, answer } = useChat(chatId, onError, onTurnEnd, past, sessionId)
  const attachments = useAttachments(onError)
  const [zoomed, setZoomed] = useState<ChatImage | null>(null)
  // A modal dialog inside a hidden tab would still block the whole window.
  if (zoomed && !visible) setZoomed(null)
  const status = chatStatusOf(chat)
  useEffect(() => onStatus(status), [status]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onSession(chat.sessionId), [chat.sessionId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Follow new output only while the reader is already at the bottom.
  const log = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  useEffect(() => {
    if (visible && follow.current && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [chat.items, chat.requests, visible])

  const working = chat.state === 'working'
  const since = useRef(0)
  since.current = working ? since.current || Date.now() : 0
  return (
    <div className="chatview" data-testid="chat-view" style={{ ...rect, display: visible ? 'flex' : 'none' }} onMouseDown={onFocusPane}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        if (chat.state !== 'ended') void attachments.add(e.dataTransfer.files)
      }}
    >
      <div className="diff-bar">
        <span className="diff-sum">{chat.model ?? 'Chat with Claude'}</span>
        <span className="diff-bar-actions">
          <button type="button" className="ibtn" title="Past chats in this worktree" aria-label="Past chats" data-testid="chat-history" onClick={onHistory}>
            <Ico as={History} size={14} />
          </button>
          {chat.sessionId && (
            <button type="button" className="ibtn" title="Continue this conversation in a terminal" aria-label="Continue in terminal" data-testid="chat-to-terminal" disabled={working} onClick={() => onContinueInTerminal(chat.sessionId!)}>
              <Ico as={SquareTerminal} size={14} />
            </button>
          )}
        </span>
      </div>
      <div
        className="chat-log"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
      >
        <div className="chat-column">
          {chat.items.length === 0 && <p className="chat-empty">Ask Claude about this worktree.</p>}
          {chat.items.map((item) => <ChatEntry key={item.id} item={item} onZoom={setZoomed} />)}
          {chat.requests.map((r) => <ChatRequestCard key={r.id} request={r} onAnswer={(a) => answer(r, a)} />)}
          {visible && working && !chat.requests.length && <ChatWorking chat={chat} since={since.current} />}
        </div>
      </div>
      <Composer
        chatId={chatId}
        visible={visible}
        onError={onError}
        account={account}
        mode={mode}
        working={working}
        ended={chat.state === 'ended'}
        focused={focused && visible}
        onMode={changeMode}
        attachments={attachments}
        loadMenu={loadMenu}
        onZoom={setZoomed}
        onSend={(text, images) => {
          follow.current = true
          return send(text, images)
        }}
        onStop={stop}
      />
      {zoomed && visible && <ImageViewer image={zoomed} onClose={() => setZoomed(null)} />}
    </div>
  )
}
