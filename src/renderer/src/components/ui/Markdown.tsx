import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const PLUGINS = [remarkGfm]

/** Markdown from Claude. Raw HTML is not rendered (react-markdown default) and links/images are inert text, so nothing can navigate the window. */
export function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={PLUGINS}
      components={{
        a: ({ href, children }) => <span className="md-link" title={href}>{children}</span>,
        img: ({ alt }) => <span className="md-link">{alt ?? 'image'}</span>
      }}
    >
      {text}
    </ReactMarkdown>
  )
}
