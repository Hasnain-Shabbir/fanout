import { useMemo } from 'react'
import type { DiffLine } from '../../lib/diff'
import { applyRanges, highlightLine } from '../../lib/syntax'

/** One line's text with syntax colours and, for a modified line, the darker changed-text highlight. */
function Code({ l, lang }: { l: DiffLine; lang: string | null }) {
  const segs = useMemo(() => applyRanges(highlightLine(l.text, lang), l.ranges), [l, lang])
  return (
    <span className="dtext">
      {segs.map((s, i) => (s.cls || s.changed ? <span key={i} className={`${s.cls ?? ''} ${s.changed ? 'wd' : ''}`}>{s.text}</span> : s.text))}
    </span>
  )
}

export function UnifiedLine({ l, lang }: { l: DiffLine; lang: string | null }) {
  if (l.kind === 'hunk') return <div className="dl hunk"><span className="dno" /><span className="dno" /><span className="dtext">@@ {l.text}</span></div>
  if (l.kind === 'meta' || l.kind === 'note') return <div className={`dl ${l.kind}`}><span className="dno" /><span className="dno" /><span className="dtext">{l.text}</span></div>
  return (
    <div className={`dl ${l.kind}`}>
      <span className="dno">{l.oldNo ?? ''}</span>
      <span className="dno">{l.newNo ?? ''}</span>
      <span className="dsign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</span>
      <Code l={l} lang={lang} />
    </div>
  )
}

export function SplitCell({ l, lang }: { l?: DiffLine; lang: string | null }) {
  if (!l) return <div className="dl empty"><span className="dno" /><span className="dtext" /></div>
  const n = l.kind === 'del' ? l.oldNo : l.kind === 'add' ? l.newNo : l.oldNo
  return (
    <div className={`dl ${l.kind}`}>
      <span className="dno">{n ?? ''}</span>
      <Code l={l} lang={lang} />
    </div>
  )
}
