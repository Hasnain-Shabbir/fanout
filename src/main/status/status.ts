/**
 * Status heuristics. PURE: no timers, no Electron, no I/O; the clock is always passed in.
 *
 * Signals (all derived from the pty byte stream; nothing is logged or persisted):
 *  - output recency: a terminal that produced (non-echo) VISIBLE output within `quietMs` is Working.
 *    Claude's spinner redraws characters continuously while it works, so silence means it stopped.
 *    Chunks that are only escape codes (title updates, cursor show/hide, bare redraw moves) are not
 *    work: an idle TUI can emit them forever, which used to keep the spinner on.
 *  - echo suppression: output within `echoMs` after the user's keystroke, or `RESIZE_SETTLE_MS` after a
 *    resize (a full transcript redraw can take seconds), is echo / redraw, not Claude working.
 *  - a new terminal starts Idle and only becomes Working on real output.
 *  - terminal bell (BEL outside OSC sequences) after the last keystroke => Needs input.
 *  - prompt-like text in the last few hundred chars of output (permission / yes-no / trust
 *    prompts) once the terminal is quiet => Needs input. The tail is cleared on every keystroke,
 *    so answering a prompt can never leave a stale match behind.
 *  - Idle: quiet and neither of the above. Exited: the process ended.
 * Only `claude` terminals can be Needs input; `shell` terminals are just Working/Idle/Exited and
 * never feed the worktree aggregate, notifications or the dock badge (a dev server is not "work").
 *
 * Opt-in Claude Code hook events (see hooks/): when a claude terminal has received one, it takes
 * PRECEDENCE over the heuristics above (`classifyWithHook`), except where a hook cannot know: Stop does not
 * fire on a user interrupt, so a hook-"working" terminal that has gone quiet falls back to the heuristics.
 * Terminals without hook events (hooks not installed, older session) are classified by heuristics only.
 */
import type { PtyStatus, TerminalKind } from '../../shared/types'
import type { HookEventName } from '../../shared/hooksConfig'
import { aggregate } from '../../shared/statusRank'

export interface StatusThresholds {
  quietMs: number
  minWorkMs: number
  echoMs: number
}

export const TAIL_CHARS = 800

/** Output this soon after a resize (or a tab being shown, which fits it) is a redraw. Each resize restarts it, so dragging the window extends it. */
export const RESIZE_SETTLE_MS = 1500

/** Matched against ANSI-stripped recent output. Tuned for Claude Code's permission dialogs. */
export const PROMPT_PATTERNS: RegExp[] = [
  /Do you want to (?:proceed|make this edit|create|allow|run|overwrite|apply)/i,
  /Do you trust the (?:files|contents)/i,
  /\(y\/n\)|\[y\/n\]|\(Y\/n\)|\[Y\/n\]/,
  /[❯>]\s*1\.\s*Yes\b/,
  /\bEsc to cancel\b/i,
  /Press Enter to continue/i,
  // Claude's own question UI (AskUserQuestion) and plan approval: footer hints and option labels that only these dialogs draw.
  /Enter to select/i,
  /to navigate\b.*\bEsc to (?:cancel|exit)/i,
  /Would you like to proceed\?/i,
  /Ready to (?:code|submit|implement)\?/i,
  /\bChat about this\b/,
  /\bType something\b/
]

const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
const CSI_FWD = /\x1b\[\d*C/g
const CSI = /\x1b\[[0-?]*[ -/]*[@-~]/g
const ESC_OTHER = /\x1b[@-Z\\-_]|\x1b[()][A-Za-z0-9]/g
// eslint-disable-next-line no-control-regex
const CTRL = /[\x00-\x08\x0b-\x1f\x7f]/g

/** True if `data` contains a real terminal bell (a BEL that is not an OSC terminator). */
export function hasBell(data: string): boolean {
  return data.includes('\x07') && data.replace(OSC, '').includes('\x07')
}

export function stripAnsi(data: string): string {
  return data.replace(OSC, '').replace(CSI_FWD, ' ').replace(CSI, '').replace(ESC_OTHER, '').replace(CTRL, '')
}

export function matchesPrompt(tail: string): boolean {
  return PROMPT_PATTERNS.some((re) => re.test(tail))
}

export type HookState = 'working' | 'needs-input' | 'idle'

/** Map a hook event (and Notification type) to the state it implies; null = carries no status information. */
export function hookStateFor(event: HookEventName | string, notificationType?: string): HookState | null {
  switch (event) {
    case 'UserPromptSubmit':
      return 'working'
    case 'PermissionRequest':
      return 'needs-input'
    case 'Stop':
    case 'StopFailure':
    case 'SessionStart':
      return 'idle'
    case 'Notification':
      if (notificationType === 'permission_prompt' || notificationType === 'elicitation_dialog' || notificationType === 'elicitation_url_dialog' || notificationType === 'agent_needs_input') return 'needs-input'
      if (notificationType === 'idle_prompt') return 'idle'
      return null
    default:
      return null
  }
}

export interface Activity {
  kind: TerminalKind
  exited: boolean
  startedAt: number
  lastActivityAt: number // last non-echo visible output; -Infinity = none yet
  lastInputAt: number // 0 = user never typed
  lastResizeAt: number
  bellAt: number
  tail: string
  /** Last status-bearing hook event for this terminal (null = none yet: heuristics only). */
  hook: { state: HookState; at: number } | null
}

export function newActivity(kind: TerminalKind, now: number): Activity {
  // lastActivityAt = -Infinity: never active yet, so a fresh terminal is Idle until it prints something.
  return { kind, exited: false, startedAt: now, lastActivityAt: Number.NEGATIVE_INFINITY, lastInputAt: 0, lastResizeAt: 0, bellAt: 0, tail: '', hook: null }
}

/** A validated hook event arrived for this terminal. Returns false if it carries no status (ignored). */
export function recordHook(a: Activity, event: HookEventName | string, notificationType: string | undefined, now: number): boolean {
  if (a.kind !== 'claude') return false
  const state = hookStateFor(event, notificationType)
  if (!state) return false
  a.hook = { state, at: now }
  // A turn starting is activity: it gives the spinner the normal quiet window to start streaming (the
  // keystroke that submitted the prompt was echo and did not count), so there is no idle flicker.
  if (state === 'working') a.lastActivityAt = now
  return true
}

export function recordOutput(a: Activity, data: string, now: number, thr: StatusThresholds): void {
  const text = stripAnsi(data)
  const echo = now - a.lastInputAt < thr.echoMs || (a.lastResizeAt > 0 && now - a.lastResizeAt < Math.max(thr.echoMs, RESIZE_SETTLE_MS))
  if (!echo && text.trim() !== '') a.lastActivityAt = now
  if (a.kind === 'claude') {
    if (hasBell(data)) a.bellAt = now
    a.tail = (a.tail + text).slice(-TAIL_CHARS)
  }
}

export function recordInput(a: Activity, now: number): void {
  a.lastInputAt = now
  // A keystroke answers a pending bell. Cleared by event order, not by comparing timestamps: a fast program can ring the bell in
  // the very same millisecond as the Enter that triggered it, and that bell must still count (the keystroke came first).
  a.bellAt = 0
  a.tail = '' // answering a prompt must not leave a stale prompt match behind
}

export function recordResize(a: Activity, now: number): void {
  a.lastResizeAt = now
}

/**
 * Hook-driven status, or null when the hook cannot decide and the heuristics must:
 *  - idle: Stop / idle_prompt / SessionStart -> idle.
 *  - needs-input: PermissionRequest / permission_prompt / elicitation -> needs input until you type; after your
 *    keystroke you answered, so it is working while output streams, else heuristics.
 *  - working: UserPromptSubmit -> working while output is recent; once quiet, heuristics (Stop is not sent on interrupt).
 */
export function classifyWithHook(a: Activity, now: number, thr: StatusThresholds): PtyStatus | null {
  const h = a.hook
  if (a.exited || a.kind !== 'claude' || !h) return null
  const recent = now - a.lastActivityAt < thr.quietMs
  switch (h.state) {
    case 'idle':
      return 'idle'
    case 'needs-input':
      return a.lastInputAt > h.at ? (recent ? 'working' : null) : 'needs-input'
    case 'working':
      return recent ? 'working' : null
  }
}

export function classify(a: Activity, now: number, thr: StatusThresholds): PtyStatus {
  if (a.exited) return 'exited'
  const viaHook = classifyWithHook(a, now, thr)
  if (viaHook) return viaHook
  if (now - a.lastActivityAt < thr.quietMs) return 'working'
  if (a.kind === 'claude' && (a.bellAt > 0 || matchesPrompt(a.tail))) return 'needs-input'
  return 'idle'
}

/** ms until `classify` could change on its own (no new output), or null if it can't. */
export function nextCheckDelay(a: Activity, now: number, thr: StatusThresholds): number | null {
  if (a.exited) return null
  // Hook says idle, or is waiting on you: nothing can change until the next event or keystroke.
  if (a.kind === 'claude' && a.hook && (a.hook.state === 'idle' || (a.hook.state === 'needs-input' && a.lastInputAt <= a.hook.at))) return null
  const remaining = thr.quietMs - (now - a.lastActivityAt)
  return remaining > 0 ? remaining + 25 : null
}

export { aggregate }

export const worktreeKey = (projectId: string, path: string) => `${projectId}::${path}`

export interface TermMeta {
  projectId: string
  worktreePath: string
  kind: TerminalKind
}

export type NotifyKind = 'needs-input' | 'finished'

export interface StatusChange {
  id: string
  meta: TermMeta
  from: PtyStatus
  to: PtyStatus
  notify?: NotifyKind
}

interface Entry {
  meta: TermMeta
  act: Activity
  status: PtyStatus
  workStartedAt: number | null
}

/** Holds per-terminal activity and reports transitions. Still pure: `now` is always passed in. */
export class StatusTracker {
  private entries = new Map<string, Entry>()

  add(id: string, meta: TermMeta, now: number): void {
    const act = newActivity(meta.kind, now)
    this.entries.set(id, { meta, act, status: 'idle', workStartedAt: null })
  }

  remove(id: string): void {
    this.entries.delete(id)
  }

  has(id: string): boolean {
    return this.entries.has(id)
  }

  output(id: string, data: string, now: number, thr: StatusThresholds): void {
    const e = this.entries.get(id)
    if (e) recordOutput(e.act, data, now, thr)
  }

  input(id: string, now: number): void {
    const e = this.entries.get(id)
    if (e) recordInput(e.act, now)
  }

  /** A validated hook event for terminal `id`. Returns true if it carried status for a Claude terminal. */
  hookEvent(id: string, event: string, notificationType: string | undefined, now: number): boolean {
    const e = this.entries.get(id)
    return e ? recordHook(e.act, event, notificationType, now) : false
  }

  /** Meta of a tracked terminal (used to validate hook events against the terminal they claim to come from). */
  /** Claude terminals that are working now. */
  working(): { id: string; projectId: string; path: string }[] {
    return [...this.entries].filter(([, e]) => e.meta.kind === 'claude' && e.status === 'working').map(([id, e]) => ({ id, projectId: e.meta.projectId, path: e.meta.worktreePath }))
  }

  meta(id: string): TermMeta | undefined {
    return this.entries.get(id)?.meta
  }

  resize(id: string, now: number): void {
    const e = this.entries.get(id)
    if (e) recordResize(e.act, now)
  }

  exit(id: string): void {
    const e = this.entries.get(id)
    if (e) e.act.exited = true
  }

  /** Re-classify everything; returns only the terminals whose status changed. */
  evaluate(now: number, thr: StatusThresholds): StatusChange[] {
    const changes: StatusChange[] = []
    for (const [id, e] of this.entries) {
      const to = classify(e.act, now, thr)
      if (to === e.status) continue
      const from = e.status
      let notify: NotifyKind | undefined
      if (e.meta.kind === 'claude') {
        if (to === 'needs-input') notify = 'needs-input'
        else if (from === 'working' && to === 'idle') {
          // "Finished" = it genuinely worked on something you asked for: you typed at some point
          // (so startup redraws don't count) and it ran long enough to be worth interrupting you.
          const workedMs = e.act.lastActivityAt - (e.workStartedAt ?? e.act.lastActivityAt)
          if (e.act.lastInputAt > 0 && workedMs >= thr.minWorkMs) notify = 'finished'
        }
      }
      if (to === 'working') e.workStartedAt = from === 'working' ? e.workStartedAt : e.act.lastActivityAt
      e.status = to
      changes.push({ id, meta: e.meta, from, to, notify })
    }
    return changes
  }

  /** True while any terminal could still flip status without new output (drives the timer). */
  nextDelay(now: number, thr: StatusThresholds): number | null {
    let min: number | null = null
    for (const e of this.entries.values()) {
      const d = nextCheckDelay(e.act, now, thr)
      if (d !== null && (min === null || d < min)) min = d
    }
    return min
  }

  snapshot(): { pty: Record<string, PtyStatus>; worktree: Record<string, PtyStatus>; hooked: Record<string, boolean> } {
    const pty: Record<string, PtyStatus> = {}
    const hooked: Record<string, boolean> = {}
    const groups = new Map<string, PtyStatus[]>()
    for (const [id, e] of this.entries) {
      pty[id] = e.status
      if (e.act.hook) hooked[id] = true
      if (e.meta.kind !== 'claude') continue
      const k = worktreeKey(e.meta.projectId, e.meta.worktreePath)
      groups.set(k, [...(groups.get(k) ?? []), e.status])
    }
    const worktree: Record<string, PtyStatus> = {}
    for (const [k, list] of groups) worktree[k] = aggregate(list)!
    return { pty, worktree, hooked }
  }
}

export interface NotifyContext {
  enabled: boolean
  muted: boolean
  windowFocused: boolean
  /** key of the worktree the user is looking at, if any */
  activeKey: string | null
  key: string
}

/** Notify unless disabled/muted, or the user is already looking at that worktree in a focused window. */
export function shouldNotify(c: NotifyContext): boolean {
  if (!c.enabled || c.muted) return false
  return !(c.windowFocused && c.activeKey === c.key)
}

/** Dock badge: worktrees (not terminals) needing input, excluding muted projects. */
export function needsInputCount(worktree: Record<string, PtyStatus>, mutedProjectIds: Set<string>): number {
  let n = 0
  for (const [k, s] of Object.entries(worktree)) {
    if (s !== 'needs-input') continue
    if (mutedProjectIds.has(k.split('::')[0])) continue
    n++
  }
  return n
}
