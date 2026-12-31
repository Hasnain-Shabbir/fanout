import { REVIEW_GROUPS } from '@shared/review'
import { Check, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Ico, StatusBadge } from '../../components/ui/primitives'
import { annotateWordDiff, parsePatch } from '../../lib/diff'
import { languageFor } from '../../lib/syntax'
import { UnifiedLine } from '../diff/DiffLines'
import { FlowNav, flowsWithRest } from './FlowNav'
import { FlowStepHead } from './FlowStepHead'
import { useFlows } from './useFlows'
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
  const [byFlow, setByFlow] = useState(false)
  const [flowAt, setFlowAt] = useState(0)
  const { flows: view, building, error: flowError, build } = useFlows(projectId, path, mode, summary)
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
  const lang = current ? languageFor(current.path) : null
  const flows = useMemo(() => (byFlow && view ? flowsWithRest(view) : []), [byFlow, view])
  const flowIndex = Math.min(flowAt, Math.max(0, flows.length - 1))
  const flow = flows[flowIndex]
  const reviewed = new Set(files.filter((f) => f.reviewed).map((f) => f.path))
  /** What Next and Previous walk. */
  const order = flow ? flow.steps.map((s) => s.path) : files.map((f) => f.path)
  const pos = order.indexOf(selected ?? '')

  const openFlow = (i: number) => {
    setFlowAt(i)
    const steps = flows[i]?.steps ?? []
    const first = steps.find((s) => !reviewed.has(s.path)) ?? steps[0]
    if (first) setSelected(first.path)
  }
  const group = async () => {
    const built = await build()
    if (!built) return
    setFlowAt(0)
    setSelected(built.flows[0]?.steps[0]?.path ?? built.other[0] ?? selected)
  }
  // Entering a flow (or a rebuild) puts the reader on one of its steps.
  useEffect(() => {
    if (flow && !order.includes(selected ?? '')) openFlow(flowIndex)
  }, [flows]) // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const run = { Escape: onClose, j: () => step(1, order), k: () => step(-1, order), m: () => void toggleMark(order) }[e.key]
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
        <div className="seg" role="group" aria-label="How to read it">
          <button type="button" className={byFlow ? 'on' : ''} data-testid="review-by-flow" onClick={() => setByFlow(true)}>By flow</button>
          <button type="button" className={byFlow ? '' : 'on'} data-testid="review-by-file" onClick={() => setByFlow(false)}>By file</button>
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
          {byFlow ? (
            <FlowNav view={view} flows={flows} at={flowIndex} files={files} selected={selected} building={building} error={flowError} onFlow={openFlow} onSelect={setSelected} onBuild={() => void group()} />
          ) : (
          <>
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
          </>
          )}
        </nav>
        <main className="review-main">
          {error && <pre className="err" data-testid="review-error">{error}</pre>}
          {flow && <FlowStepHead flow={flow} selected={selected} reviewed={reviewed} />}
          {current && (
            <div className="review-title">
              <StatusBadge status={current.status} />
              <span>{current.oldPath ? `${current.oldPath} → ` : ''}{current.path}</span>
              <span className="review-pos">{flow ? 'Step' : 'File'} {pos + 1} of {order.length}</span>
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
            <button type="button" className="mini" data-testid="review-prev" disabled={pos <= 0} onClick={() => step(-1, order)}>Previous · K</button>
            <button type="button" className="mini" data-testid="review-next" disabled={pos >= order.length - 1} onClick={() => step(1, order)}>Next · J</button>
            <button type="button" className="mini review-mark" data-testid="review-mark" disabled={!current} onClick={() => void toggleMark(order)}>
              {current?.reviewed ? 'Unmark' : 'Mark reviewed'} · M
            </button>
          </footer>
        </main>
      </div>
    </div>
  )
}
