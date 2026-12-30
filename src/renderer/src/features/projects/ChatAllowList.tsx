import { isEmptyAllow, ruleLabel, type ChatAllow, type ChatAllowKind } from '@shared/chatAllow'
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { errMsg } from '../../app/helpers'
import { Ico } from '../../components/ui/primitives'

/** What "Always allow" in this project's chats has saved. Removing takes effect at once, without Save. */
export function ChatAllowList({ projectId }: { projectId: string }) {
  const [allow, setAllow] = useState<ChatAllow | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    window.api.chat.allowed(projectId).then((a) => live && setAllow(a), (e) => live && setError(errMsg(e)))
    return () => { live = false }
  }, [projectId])
  const forget = (kind: ChatAllowKind, value: string) => window.api.chat.forget(projectId, kind, value).then(setAllow, (e) => setError(errMsg(e)))

  const rows: { kind: ChatAllowKind; value: string; text: string; type: string }[] = allow
    ? [
        ...(allow.edits ? [{ kind: 'edits' as const, value: '', text: 'All file edits', type: 'edits' }] : []),
        ...allow.rules.map((r) => ({ kind: 'rules' as const, value: r, text: ruleLabel(r), type: 'rule' })),
        ...allow.commands.map((c) => ({ kind: 'commands' as const, value: c, text: c, type: 'exact command' })),
        ...allow.folders.map((f) => ({ kind: 'folders' as const, value: f, text: f, type: 'folder' }))
      ]
    : []
  return (
    <div data-testid="chat-allow-list">
      <div>Always allowed in chat</div>
      {error && <pre className="err">{error}</pre>}
      {allow && isEmptyAllow(allow) && <div className="hint tight">Nothing yet. "Always allow" on a chat's permission request adds to this list.</div>}
      {rows.length > 0 && (
        <ul className="allow-list">
          {rows.map((r) => (
            <li key={`${r.kind}:${r.value}`} data-testid="chat-allow-row">
              <code title={r.value || r.text}>{r.text}</code>
              <span className="hint">{r.type}</span>
              <button type="button" className="ibtn" title="Ask about this again" aria-label={`Remove ${r.text}`} onClick={() => void forget(r.kind, r.value)}><Ico as={X} size={12} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
