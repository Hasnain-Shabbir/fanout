import { isValidElement, useMemo, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { highlightLine, languageNamed } from '../../lib/syntax'
import { CopyButton } from './CopyButton'

const PLUGINS = [remarkGfm]
/** Beyond this a block is shown plain: colouring it on every streamed chunk would stall. */
const MAX_COLOURED_LINES = 400

function CodeBlock({ children }: { children?: ReactNode }) {
  const props = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children.props : {}
  const code = String(props.children ?? '').replace(/\n$/, '')
  const name = /language-(\S+)/.exec(props.className ?? '')?.[1] ?? ''
  const lines = useMemo(() => {
    const all = code.split('\n')
    const lang = all.length > MAX_COLOURED_LINES ? null : languageNamed(name)
    return all.map((line) => highlightLine(line, lang))
  }, [code, name])
  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span>{name || 'text'}</span>
        <CopyButton text={code} label="Copy code" />
      </div>
      <pre>
        <code>
          {lines.map((segs, i) => (
            <span key={i}>
              {segs.map((s, j) => <span key={j} className={s.cls}>{s.text}</span>)}
              {i < lines.length - 1 ? '\n' : ''}
            </span>
          ))}
        </code>
      </pre>
    </div>
  )
}

/** Markdown from Claude. Raw HTML is not rendered (react-markdown default) and links/images are inert text, so nothing can navigate the window. */
export function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={PLUGINS}
      components={{
        pre: CodeBlock,
        a: ({ href, children }) => <span className="md-link" title={href}>{children}</span>,
        img: ({ alt }) => <span className="md-link">{alt ?? 'image'}</span>
      }}
    >
      {text}
    </ReactMarkdown>
  )
}
