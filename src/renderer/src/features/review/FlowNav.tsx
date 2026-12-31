import type { Flow, FlowStep, FlowView } from '@shared/flows'
import type { ReviewFile } from '@shared/types'
import { Check } from 'lucide-react'
import { Ico } from '../../components/ui/primitives'
import { fmtTok } from '../../lib/format'

/** What the flow list shows: Claude's flows, then everything that is in none of them. */
export function flowsWithRest(view: FlowView): Flow[] {
  if (!view.other.length) return view.flows
  const steps: FlowStep[] = view.other.map((path) => ({ path, title: path.split('/').pop() ?? path, what: '', input: '', output: '' }))
  return [...view.flows, { title: `Other changes (${view.other.length})`, steps }]
}

export function FlowNav({ view, flows, at, files, selected, building, error, onFlow, onSelect, onBuild }: {
  view: FlowView | null
  flows: Flow[]
  at: number
  files: ReviewFile[]
  selected: string | null
  building: boolean
  error: string | null
  onFlow: (i: number) => void
  onSelect: (path: string) => void
  onBuild: () => void
}) {
  const flow = flows[at]
  const done = new Set(files.filter((f) => f.reviewed).map((f) => f.path))
  if (!view || !flow) {
    return (
      <div className="flow-start">
        <p>Group the changed files by what they do, in the order the code runs.</p>
        <button type="button" className="mini review-mark" data-testid="flow-build" disabled={building || !files.length} onClick={onBuild}>{building ? 'Grouping…' : 'Group into flows'}</button>
        <p className="hint">One Claude call on this project's account. It gets the changed file names and shortened diffs; secret and lock files are sent by name only.</p>
        {error && <pre className="err" data-testid="flow-error">{error}</pre>}
      </div>
    )
  }
  return (
    <div className="flow-nav">
      <div className="flow-head">
        <select value={at} aria-label="Flow" data-testid="flow-select" onChange={(e) => onFlow(Number(e.target.value))}>
          {flows.map((f, i) => <option key={i} value={i}>{f.title}</option>)}
        </select>
        <div className="dim">Flow {at + 1} of {flows.length} · {flow.steps.filter((s) => done.has(s.path)).length} of {flow.steps.length} steps reviewed</div>
      </div>
      <div className="flow-steps">
        {flow.steps.map((s, i) => (
          <button key={s.path} type="button" className={s.path === selected ? 'sel' : ''} title={s.path} data-testid={`flow-step-${s.path}`} data-reviewed={done.has(s.path)} onClick={() => onSelect(s.path)}>
            <span className="flow-mark">{done.has(s.path) ? <Ico as={Check} size={12} /> : i + 1}</span>
            <span className="flow-text"><span>{s.title}</span><span className="dim">{s.path.split('/').pop()}</span></span>
          </button>
        ))}
      </div>
      <div className="flow-foot">
        {view.other.length > 0 && view.flows.length > 0 && (
          <div>{view.other.length} changed {view.other.length === 1 ? 'file is' : 'files are'} in no flow · <button type="button" className="flow-link" data-testid="flow-rest" onClick={() => onFlow(flows.length - 1)}>Show</button></div>
        )}
        <div className="dim" data-testid="flow-cost">
          {view.stale ? 'The code changed since these flows were built' : `Flows built with ${fmtTok(view.tokens)} tokens · saved until the code changes`} ·{' '}
          <button type="button" className="flow-link" data-testid="flow-rebuild" disabled={building} onClick={onBuild}>{building ? 'Grouping…' : 'Rebuild'}</button>
        </div>
        {error && <pre className="err">{error}</pre>}
      </div>
    </div>
  )
}
