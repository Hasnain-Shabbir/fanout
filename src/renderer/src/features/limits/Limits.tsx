import { WINDOW_NAME, type AccountLimits } from '@shared/limits'
import type { useLimits } from './useLimits'

const when = (ms: number) => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })

function Meter({ label, percent, resetsAt }: { label: string; percent: number; resetsAt?: number }) {
  const tone = percent >= 95 ? 'hot' : percent >= 80 ? 'warm' : ''
  return (
    <span className={`limit ${tone}`} title={`${label}: ${Math.round(percent)}% used${resetsAt ? `, resets ${when(resetsAt)}` : ''}`}>
      {label}
      <span className="limit-bar"><span style={{ width: `${Math.min(100, percent)}%` }} /></span>
      <b>{Math.round(percent)}%</b>
    </span>
  )
}

/** The status bar part: how much of the plan is used, and what has been paid beyond it. */
export function LimitMeters({ limits }: { limits: AccountLimits | undefined }) {
  const reading = limits?.reading
  if (limits?.failed && !reading) return <span className="limit warm" data-testid="limits" title="Fanout could not read your plan limits, so it cannot stop sessions at them.">limits not checked</span>
  if (!reading) return null
  return (
    <span className="limits" data-testid="limits">
      {reading.session && <Meter label="Session" {...reading.session} />}
      {reading.week && <Meter label="Week" {...reading.week} />}
      {!!reading.extra?.used && (
        <span className="limit hot" title={`Extra usage billed this month${reading.extra.limit ? `, of a ${reading.extra.limit.toFixed(2)} limit` : ''}`}>
          Extra {reading.extra.currency === 'USD' ? '$' : `${reading.extra.currency} `}{reading.extra.used.toFixed(2)}
        </span>
      )}
    </span>
  )
}

export function LimitBanner({ limits, stopping }: { limits: ReturnType<typeof useLimits>; stopping: boolean }) {
  return limits.alerts.map(([name, a]) => (
    <div key={name} className="limit-banner" role="alert" data-testid="limit-banner">
      <b>{WINDOW_NAME[a.blocked!.window]} reached{name ? ` on ${name}` : ''}</b>
      <span>
        {a.stopped.length ? `Stopped: ${a.stopped.join(', ')}. Your conversations are kept.` : stopping ? 'New work is stopped as soon as it starts.' : 'New work may be billed as extra usage.'}
        {a.blocked!.resetsAt ? ` Resets ${when(a.blocked!.resetsAt)}.` : ''}
      </span>
      <span className="limit-actions">
        <button type="button" className="primary" data-testid="limit-ok" onClick={() => limits.dismiss(name)}>OK</button>
        {stopping && <button type="button" data-testid="limit-continue" onClick={() => limits.carryOn(name)}>Continue with extra usage (costs money)</button>}
      </span>
    </div>
  ))
}
