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

/** For the status bar: how old a reading may be before showing it reads again. */
const STALE_MS = 60_000
/** A terminal's status can flip several times within one turn; that is not several reasons to read. */
const MIN_GAP_MS = 15_000
/** Esc twice in a row opens Claude Code's rewind menu, and a stopped session still redraws for a moment. */
const AGAIN_MS = 15_000

interface Account extends AccountLimits {
  checkedAt: number
  reading: AccountLimits['reading']
  continuedUntil: number
  checking: boolean
  alerted: string
}

/** Reads the plan limits when a session starts or finishes working, and interrupts sessions when a limit is used up. No timers. */
export class LimitGuard {
  private accounts = new Map<string, Account>()
  private interrupted = new Map<string, number>()
  /** Sessions working at the last update, by id, with their account. */
  private before = new Map<string, string>()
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

  private due(a: Account, age: number): boolean {
    return !a.checking && this.now() - a.checkedAt >= age
  }

  /** Call whenever a session starts or stops working. */
  update(): void {
    const working = this.deps.working()
    const now = new Map(working.map((s) => [s.id, s.account]))
    const changed = new Set([...[...now].filter(([id]) => !this.before.has(id)), ...[...this.before].filter(([id]) => !now.has(id))].map(([, account]) => account))
    this.before = now
    for (const name of changed) if (this.due(this.account(name), MIN_GAP_MS)) void this.check(name)
    this.enforce(working)
  }

  /** For the status bar: read unless the last reading is recent. */
  async refresh(name: string): Promise<LimitState> {
    if (this.due(this.account(name), STALE_MS)) await this.check(name)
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
}
