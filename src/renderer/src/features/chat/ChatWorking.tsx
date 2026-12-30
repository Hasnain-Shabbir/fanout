import type { ChatState } from '@shared/chat'
import { useEffect, useState } from 'react'
import { chatActivity, elapsedLabel } from '../../lib/chatActivity'

/** Mounted only while the chat is working and on screen, so its clock never runs when idle. */
export function ChatWorking({ chat, since }: { chat: ChatState; since: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="chat-working" data-testid="chat-working">
      <span className="chat-activity">{chatActivity(chat)}… · {elapsedLabel(now - since)}</span>
      {chat.tasks.map((t) => (
        <span key={t.id} className="chat-task" data-testid="chat-task">
          {t.label}
          {t.lastTool ? ` · ${t.lastTool}` : ''}
        </span>
      ))}
    </div>
  )
}
