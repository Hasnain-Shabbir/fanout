import type { Settings, StatusSnapshot } from '../../shared/types'
import { StatusTracker, type StatusChange, type StatusThresholds, type TermMeta } from './status'

/**
 * Timer wrapper around the pure StatusTracker. The timer only runs while some terminal can still
 * flip status without new output (i.e. it was recently active); fully settled => no timer, zero CPU.
 */
export class StatusService {
  private tracker = new StatusTracker()
  private timer: NodeJS.Timeout | null = null
  private lastJson = ''

  constructor(
    private getSettings: () => Settings,
    private onSnapshot: (s: StatusSnapshot) => void,
    private onChanges: (c: StatusChange[]) => void
  ) {}

  private thr(): StatusThresholds {
    const s = this.getSettings()
    return { quietMs: s.statusQuietMs, minWorkMs: s.statusMinWorkMs, echoMs: s.statusEchoMs }
  }

  add(id: string, meta: TermMeta): void {
    this.tracker.add(id, meta, Date.now())
    this.tick()
  }

  output(id: string, data: string): void {
    this.tracker.output(id, data, Date.now(), this.thr())
    // First output after a settled period must flip to Working immediately; while a timer is
    // already pending the next tick picks it up, so a chunk flood costs nothing extra.
    if (!this.timer) this.tick()
  }

  input(id: string): void {
    this.tracker.input(id, Date.now())
    this.tick()
  }

  resize(id: string): void {
    this.tracker.resize(id, Date.now())
  }

  /** A hook event already validated by main. Takes precedence over the heuristics for that terminal. */
  hookEvent(id: string, event: string, notificationType?: string): void {
    if (this.tracker.hookEvent(id, event, notificationType, Date.now())) this.tick()
  }

  working(): ReturnType<StatusTracker['working']> {
    return this.tracker.working()
  }

  meta(id: string): TermMeta | undefined {
    return this.tracker.meta(id)
  }

  exit(id: string): void {
    this.tracker.exit(id)
    this.tick()
  }

  remove(id: string): void {
    if (!this.tracker.has(id)) return
    this.tracker.remove(id)
    this.tick()
  }

  private tick(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const now = Date.now()
    const thr = this.thr()
    const changes = this.tracker.evaluate(now, thr)
    const snap = this.tracker.snapshot()
    const json = JSON.stringify(snap)
    if (json !== this.lastJson) {
      this.lastJson = json
      this.onSnapshot(snap)
    }
    if (changes.length) this.onChanges(changes)
    const delay = this.tracker.nextDelay(now, thr)
    // Re-check at least every 500ms while active so a chunk stream flips Working promptly.
    if (delay !== null) this.timer = setTimeout(() => this.tick(), Math.min(delay, 500))
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
