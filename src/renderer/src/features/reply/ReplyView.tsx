import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { LatestReply } from '@shared/types'
import { Ico } from '../../components/ui/primitives'
import { Copy, RefreshCw } from 'lucide-react'
import { timeAgo } from '../../lib/time'

interface Props {
  projectId: string
  worktreePath: string
  visible: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const PLUGINS = [remarkGfm]

/**
 * Read-only markdown view of the newest Claude reply in a worktree (PR titles and descriptions, summaries, tables).
 * Not a chat: it only reads the session file through `claude:latestReply`. Refreshes when shown or on the button, no timers.
 * Raw HTML in the text is not rendered (react-markdown default) and links/images are inert text, so nothing can navigate the window.
 */
export function ReplyView({ projectId, worktreePath, visible, rect, onFocusPane, onError }: Props) {
  const [reply, setReply] = useState<LatestReply | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    setLoading(true)
    try {
      const r = await window.api.latestReply(projectId, worktreePath)
      if (my === seq.current) {
        setReply(r)
        setLoaded(true)
      }
    } catch (e) {
      if (my === seq.current) onError(errMsg(e))
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [projectId, worktreePath, onError])

  useEffect(() => {
    if (visible) void load()
  }, [visible, load])

  const style = { ...rect, display: visible ? 'flex' : 'none' } as CSSProperties

  return (
    <div className="replyview" data-testid="reply-view" data-visible={visible} style={style} onMouseDown={onFocusPane}>
      <div className="diff-bar">
        <span className="diff-sum" data-testid="reply-summary">
          {reply ? <>Latest reply · {timeAgo(reply.updatedAt)}{reply.prompt ? <> · to <code>{reply.prompt}</code></> : null}</> : loading ? 'Loading…' : loaded ? 'No Claude reply found for this worktree yet.' : ''}
        </span>
        <span className="diff-bar-actions">
          <button type="button" className="ibtn" title="Copy as markdown" disabled={!reply} data-testid="reply-copy" onClick={() => void navigator.clipboard.writeText(reply?.text ?? '').catch(onError)}>
            <Ico as={Copy} size={14} />
          </button>
          <button type="button" className="ibtn" title="Refresh" data-testid="reply-refresh" onClick={() => void load()}>
            <Ico as={RefreshCw} size={14} className={loading ? 'spin' : ''} />
          </button>
        </span>
      </div>
      <div className="reply-scroll">
        {reply && (
          <article className="md" data-testid="reply-body">
            {reply.truncated && <p className="md-note">Showing part of a long reply.</p>}
            <ReactMarkdown
              remarkPlugins={PLUGINS}
              components={{
                a: ({ href, children }) => <span className="md-link" title={href}>{children}</span>,
                img: ({ alt }) => <span className="md-link">{alt ?? 'image'}</span>
              }}
            >
              {reply.text}
            </ReactMarkdown>
          </article>
        )}
      </div>
    </div>
  )
}
