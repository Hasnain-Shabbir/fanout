import { REVIEW_GROUPS } from '@shared/review'
import { Check, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Ico, StatusBadge } from '../../components/ui/primitives'
import { annotateWordDiff, parsePatch } from '../../lib/diff'
import { languageFor } from '../../lib/syntax'
import { UnifiedLine } from '../diff/DiffLines'
import { useReview } from './useReview'

const MAX_LINES = 3000

/**
 * Focused review of one worktree: it covers the whole window, so sidebar, panes and tabs are out of sight while their
 * terminals keep running underneath. Read-only apart from the reviewed marks.
 */
export function ReviewView({ projectId, path, label, needsCount, onClose, onAttention }: {
  projectId: string
  path: string
  label: string
  needsCount: number
  onClose: () => void
  onAttention: () => void
}) {
  const { mode, setMode, summary, files, current, selected, setSelected, patch, error, step, toggleMark } = useReview(projectId, path)
  const [showAll, setShowAll] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)

  // Takes the keyboard from the terminal underneath, and gives it back on leaving.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    root.current?.focus()
    return () => before?.focus()
  }, [])
  useEffect(() => {
    setShowAll(false)
    list.current?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const lines = useMemo(() => (patch ? annotateWordDiff(parsePatch(patch.patch)) : []), [patch])
  const done = files.filter((f) => f.reviewed).length
  const at = files.findIndex((f) => f.path === selected)
  const lang = current ? languageFor(current.path) : null

  const onKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const run = { Escape: onClose, j: () => step(1), k: () => step(-1), m: () => void toggleMark() }[e.key]
    if (!run) return
    e.preventDefault()
    run()
  }

  return (
    <div className="review" ref={root} tabIndex={-1} onKeyDown={onKey} data-testid="review">
      <header className="review-head">
        <strong>Review</strong>
        <span className="review-label">{label}</span>
        <div className="seg" role="group" aria-label="What to review">
          <button type="button" className={mode === 'branch' ? 'on' : ''} data-testid="review-mode-branch" onClick={() => setMode('branch')}>Whole branch</button>
          <button type="button" className={mode === 'changes' ? 'on' : ''} data-testid="review-mode-changes" onClick={() => setMode('changes')}>Uncommitted</button>
        </div>
        <span className="review-space" />
        {needsCount > 0 && (
          <button type="button" className="review-needs" data-testid="review-attention" onClick={onAttention}>
            ● {needsCount} {needsCount === 1 ? 'session needs' : 'sessions need'} input
          </button>
        )}
        <button type="button" className="mini" data-testid="review-exit" onClick={onClose}><Ico as={X} size={12} /> Exit review · Esc</button>
      </header>
      <div className="review-body">
        <nav className="review-files" ref={list} aria-label="Changed files">
          <div className="review-progress" data-testid="review-progress">
            {done} of {files.length} reviewed{summary?.baseLabel ? ` · against ${summary.baseLabel}` : ''}
            <progress value={done} max={files.length || 1} />
          </div>
          {REVIEW_GROUPS.map((g) => {
            const own = files.filter((f) => f.group === g.id)
            return own.length === 0 ? null : (
              <section key={g.id}>
                <h3>{g.label}</h3>
                {own.map((f) => (
                  <button key={f.path} type="button" className={f.path === selected ? 'sel' : ''} title={f.path} data-testid={`review-file-${f.path}`} data-reviewed={f.reviewed} onClick={() => setSelected(f.path)}>
                    <span className="review-tick">{f.reviewed && <Ico as={Check} size={13} />}</span>
                    <StatusBadge status={f.status} />
                    <span className="review-name">{f.path.split('/').pop()}</span>
                    {f.risk && <span className="review-risk">{f.risk}</span>}
                    {f.added !== null && <span className="dcount"><b className="add">+{f.added}</b> <b className="del">−{f.deleted}</b></span>}
                  </button>
                ))}
              </section>
            )
          })}
          {summary && files.length === 0 && <div className="hint indent" data-testid="review-empty">{mode === 'changes' ? 'No uncommitted changes.' : 'Nothing differs from the base branch.'}</div>}
          {summary?.truncated && <div className="hint indent err-text">Showing the first files only: this review is not complete.</div>}
        </nav>
        <main className="review-main">
          {error && <pre className="err" data-testid="review-error">{error}</pre>}
          {current && (
            <div className="review-title">
              <StatusBadge status={current.status} />
              <span>{current.oldPath ? `${current.oldPath} → ` : ''}{current.path}</span>
              <span className="review-pos">File {at + 1} of {files.length}</span>
            </div>
          )}
          <div className="review-lines" data-testid="review-lines" key={selected}>
            {patch?.binary && <div className="hint indent">Binary file: no text diff.</div>}
            {patch && !patch.binary && lines.length === 0 && <div className="hint indent">No textual changes.</div>}
            <div className="dl-table">
              {(showAll ? lines : lines.slice(0, MAX_LINES)).map((l, i) => <UnifiedLine key={i} l={l} lang={lang} />)}
            </div>
            {lines.length > MAX_LINES && !showAll && (
              <div className="hint indent">Showing the first {MAX_LINES} of {lines.length} lines. <button type="button" className="mini" onClick={() => setShowAll(true)}>Show all</button></div>
            )}
            {patch?.truncated && <div className="hint indent err-text">This diff is larger than 1 MB; the rest is cut off.</div>}
          </div>
          <footer className="review-foot">
            <button type="button" className="mini" data-testid="review-prev" disabled={at <= 0} onClick={() => step(-1)}>Previous · K</button>
            <button type="button" className="mini" data-testid="review-next" disabled={at >= files.length - 1} onClick={() => step(1)}>Next · J</button>
            <button type="button" className="mini review-mark" data-testid="review-mark" disabled={!current} onClick={() => void toggleMark()}>
              {current?.reviewed ? 'Unmark' : 'Mark reviewed'} · M
            </button>
          </footer>
        </main>
      </div>
    </div>
  )
}
