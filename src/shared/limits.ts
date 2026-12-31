/** Stop just short of the plan limit, so the next request does not spill into paid extra usage. */
export const STOP_AT_PERCENT = 98

export type LimitWindow = 'session' | 'week'

export interface WindowUsage {
  percent: number
  /** ms timestamp */
  resetsAt?: number
}

export interface LimitReading {
  session?: WindowUsage
  week?: WindowUsage
  /** Paid usage beyond the plan, in the currency's main unit. */
  extra?: { used: number; limit?: number; currency: string }
}

export interface Block {
  window: LimitWindow
  percent: number
  resetsAt?: number
}

export interface AccountLimits {
  reading: LimitReading | null
  /** The last check failed, so nothing is being watched right now. */
  failed: boolean
  blocked: Block | null
  /** The user chose to carry on until the limit resets. */
  continued: boolean
  /** Sessions interrupted because of this block, as "project / worktree". */
  stopped: string[]
}

/** By account name; '' is the default login. */
export type LimitState = Record<string, AccountLimits>

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

function windowUsage(v: unknown): WindowUsage | undefined {
  const w = obj(v)
  const percent = num(w?.utilization_precise) ?? num(w?.utilization)
  if (!w || percent === undefined) return undefined
  const resetsAt = typeof w.resets_at === 'string' ? Date.parse(w.resets_at) : NaN
  return { percent, ...(Number.isNaN(resetsAt) ? {} : { resetsAt }) }
}

/** The answer to Claude Code's usage request (an experimental API: anything unexpected is ignored). Null = no plan limits. */
export function parseUsage(raw: unknown): LimitReading | null {
  const answer = obj(raw)
  const limits = obj(answer?.rate_limits)
  if (!answer?.rate_limits_available || !limits) return null
  const reading: LimitReading = { session: windowUsage(limits.five_hour), week: windowUsage(limits.seven_day) }
  const extra = obj(limits.extra_usage)
  const used = num(extra?.used_credits)
  if (extra?.is_enabled === true && used !== undefined) {
    const scale = 10 ** (num(extra.decimal_places) ?? 2)
    const limit = num(extra.monthly_limit)
    reading.extra = { used: used / scale, currency: typeof extra.currency === 'string' ? extra.currency : 'USD', ...(limit === undefined ? {} : { limit: limit / scale }) }
  }
  return reading
}

/** The limit that is used up now, if any. With both, the one that resets last. */
export function blocking(reading: LimitReading | null, now: number): Block | null {
  const full = (['session', 'week'] as const).flatMap((window) => {
    const w = reading?.[window]
    return w && w.percent >= STOP_AT_PERCENT && (w.resetsAt === undefined || w.resetsAt > now) ? [{ window, ...w }] : []
  })
  return full.sort((a, b) => (b.resetsAt ?? Infinity) - (a.resetsAt ?? Infinity))[0] ?? null
}

export const WINDOW_NAME: Record<LimitWindow, string> = { session: 'Session limit', week: 'Weekly limit' }
