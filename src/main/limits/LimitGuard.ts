import { blocking, parseUsage, type AccountLimits, type Block, type LimitState } from '../../shared/limits'

export interface LimitSession {
  id: string
  /** Account name; '' is the default login. */
  account: string
  label: string
}

export interface GuardDeps {
  /** The raw usage answer for an account. Costs no tokens: no message is sent to a model. */
  read: (account: string) => Promise<unknown>
  /** Claude sessions that are working right now. */
  working: () => LimitSession[]
  interrupt: (id: string) => void
  stopEnabled: () => boolean
  /** `stopped` is empty when nothing was interrupted (stopping is off). */
  alert: (account: string, block: Block, stopped: string[]) => void
  onState: (state: LimitState) => void
  now?: () => number
}

const EVERY_MS = 60_000
const NEAR_MS = 20_000
const NEAR_PERCENT = 90
/** Esc twice in a row opens Claude Code's rewind menu, and a stopped session still redraws for a moment. */
const AGAIN_MS = 15_000

interface Account extends AccountLimits {
  checkedAt: number
  reading: AccountLimits['reading']
  continuedUntil: number
  checking: boolean
  alerted: string
}

/** Watches the plan limits while sessions work and interrupts them when a limit is used up. No timer while nothing works. */
export class LimitGuard {
  private accounts = new Map<string, Account>()
  private interrupted = new Map<string, number>()
  private timer: NodeJS.Timeout | null = null
  private sent = ''

  constructor(private deps: GuardDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private account(name: string): Account {
    let a = this.accounts.get(name)
    if (!a) this.accounts.set(name, (a = { reading: null, failed: false, blocked: null, continued: false, stopped: [], checkedAt: 0, continuedUntil: 0, checking: false, alerted: '' }))
    return a
  }

  private due(a: Account): boolean {
    const near = Math.max(a.reading?.session?.percent ?? 0, a.reading?.week?.percent ?? 0) >= NEAR_PERCENT
    return !a.checking && this.now() - a.checkedAt >= (near ? NEAR_MS : EVERY_MS)
  }

  /** Call whenever a session starts or stops working. */
  update(): void {
    const working = this.deps.working()
    for (const name of new Set(working.map((s) => s.account))) {
      const a = this.account(name)
      if (this.due(a)) void this.check(name)
    }
    this.enforce(working)
    if (!working.length) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
    } else if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null
        this.update()
      }, NEAR_MS)
    }
  }

  /** For the status bar: read unless the last reading is recent. */
  async refresh(name: string): Promise<LimitState> {
    if (this.due(this.account(name))) await this.check(name)
    return this.state()
  }

  /** The user accepts paying for extra usage until this limit resets. */
  continue(name: string): void {
    const a = this.accounts.get(name)
    if (!a?.blocked) return
    a.continuedUntil = a.blocked.resetsAt ?? this.now() + 60 * 60_000
    this.enforce(this.deps.working())
  }

  private async check(name: string): Promise<void> {
    const a = this.account(name)
    a.checking = true
    try {
      a.reading = parseUsage(await this.deps.read(name))
      a.failed = false
    } catch {
      // The old reading stays: a failed check must not lift a block.
      a.failed = true
    }
    a.checking = false
    a.checkedAt = this.now()
    this.enforce(this.deps.working())
  }

  private enforce(working: LimitSession[]): void {
    const now = this.now()
    for (const [id, at] of this.interrupted) if (now - at >= AGAIN_MS) this.interrupted.delete(id)
    for (const [name, a] of this.accounts) {
      a.blocked = blocking(a.reading, now)
      a.continued = !!a.blocked && now < a.continuedUntil
      if (!a.blocked) {
        a.stopped = []
        continue
      }
      if (a.continued) continue
      const episode = `${a.blocked.window}:${a.blocked.resetsAt ?? ''}`
      const first = a.alerted !== episode
      if (first) a.stopped = []
      const hit = this.deps.stopEnabled() ? working.filter((s) => s.account === name && !this.interrupted.has(s.id)) : []
      for (const s of hit) {
        this.interrupted.set(s.id, now)
        this.deps.interrupt(s.id)
      }
      const fresh = hit.map((s) => s.label).filter((l) => !a.stopped.includes(l))
      a.stopped.push(...new Set(fresh))
      if (first || fresh.length) {
        a.alerted = episode
        this.deps.alert(name, a.blocked, a.stopped)
      }
    }
    this.publish()
  }

  state(): LimitState {
    return Object.fromEntries([...this.accounts].map(([name, a]) => [name, { reading: a.reading, failed: a.failed, blocked: a.blocked, continued: a.continued, stopped: [...a.stopped] }]))
  }

  private publish(): void {
    const state = this.state()
    const json = JSON.stringify(state)
    if (json === this.sent) return
    this.sent = json
    this.deps.onState(state)
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
