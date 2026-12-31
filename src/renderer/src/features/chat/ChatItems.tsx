import type { ChatDetail, ChatItem } from '@shared/chat'
import { imageSrc, type ChatImage } from '@shared/chatImages'
import { ChevronRight } from 'lucide-react'
import { memo, useState } from 'react'
import { CopyButton } from '../../components/ui/CopyButton'
import { Markdown } from '../../components/ui/Markdown'
import { Ico } from '../../components/ui/primitives'

export function ToolDetail({ detail }: { detail: ChatDetail }) {
  if (detail.kind === 'text') return <pre className="chat-pre">{detail.text}</pre>
  return (
    <pre className="chat-pre chat-edit">
      {detail.removed && <span className="del">{detail.removed}</span>}
      {detail.added && <span className="add">{detail.added}</span>}
    </pre>
  )
}

function ToolLine({ item }: { item: Extract<ChatItem, { kind: 'tool' }> }) {
  const [open, setOpen] = useState(false)
  const more = !!item.detail || !!item.output
  return (
    <div className={`chat-tool ${item.status}`} data-testid="chat-tool" data-status={item.status}>
      <button type="button" className="chat-tool-line" disabled={!more} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="chat-bullet" />
        <b>{item.name}</b>
        <span className="chat-tool-sum">{item.summary}</span>
        {more && <Ico as={ChevronRight} size={12} className={`chat-chev ${open ? 'open' : ''}`} />}
      </button>
      {open && (
        <div className="chat-tool-body">
          {item.detail && <ToolDetail detail={item.detail} />}
          {item.output && <pre className="chat-pre chat-out">{item.output}</pre>}
        </div>
      )}
    </div>
  )
}

/** One entry of the conversation. Memoised: a streaming reply must not re-render the markdown above it. */
export const ChatEntry = memo(function ChatEntry({ item, onZoom }: { item: ChatItem; onZoom: (image: ChatImage) => void }) {
  if (item.kind === 'tool') return <ToolLine item={item} />
  if (item.kind === 'user')
    return (
      <div className="chat-user" data-testid="chat-user">
        {item.images && (
          <div className="chat-thumbs">
            {item.images.map((image, i) => (
              <button key={i} type="button" className="chat-zoom" title="View image" onClick={() => onZoom(image)}>
                <img src={imageSrc(image)} alt={`Attached image ${i + 1}`} />
              </button>
            ))}
          </div>
        )}
        {item.text}
        {item.pending && <div className="chat-pending" data-testid="chat-pending">{item.pending === 'queued' ? 'Queued' : 'Not sent: stopped before Claude read it'}</div>}
      </div>
    )
  if (item.kind === 'notice') return <div className={`chat-notice ${item.error ? 'error' : ''}`} data-testid="chat-notice">{item.text}</div>
  return (
    <div className="chat-assistant" data-testid="chat-assistant">
      <span className="chat-bullet" />
      <div className="chat-reply">
        <div className="md">
          <Markdown text={item.text} />
        </div>
        <CopyButton text={item.text} label="Copy reply as markdown" />
      </div>
    </div>
  )
})
