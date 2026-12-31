import type { Flow } from '@shared/flows'

/** Where the step sits in its flow, and what Claude says it does. Text only, from an untrusted answer. */
export function FlowStepHead({ flow, selected, reviewed }: { flow: Flow; selected: string | null; reviewed: Set<string> }) {
  const i = flow.steps.findIndex((s) => s.path === selected)
  const s = flow.steps[i]
  if (!s) return null
  return (
    <div className="flow-step-head" data-testid="flow-step-head">
      <div className="flow-track" aria-hidden="true">
        {flow.steps.map((x, n) => <span key={x.path} className={n === i ? 'at' : reviewed.has(x.path) ? 'done' : ''} />)}
      </div>
      <h2>{i + 1}. {s.title}</h2>
      {s.what && <p>{s.what}</p>}
      {(s.input || s.output) && (
        <div className="flow-io">
          <div><span className="dim">Comes in</span>{s.input}</div>
          <div><span className="dim">Goes out</span>{s.output}</div>
        </div>
      )}
    </div>
  )
}
