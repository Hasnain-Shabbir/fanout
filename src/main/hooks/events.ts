/**
 * Hook event stream: format, parsing and validation. PURE (no fs, no Electron).
 *
 * The hook script (below) appends ONE tab-separated line per Claude Code hook event to
 * `<WT_CLAUDE_DATA_DIR>/hooks/events.log`:
 *
 *   wtc1 \t <epoch seconds> \t <Event> \t <pty id> \t <session id | -> \t <notification type | -> \t <worktree path>
 *
 * Nothing from the prompt or the transcript is ever in an event. An event is DATA: it is validated field by
 * field here and then matched against a terminal the app itself created (see index.ts); it can never run
 * anything. Garbage lines are skipped.
 */
import { HOOK_EVENTS, HOOK_SCRIPT_NAME, type HookEventName } from '../../shared/hooksConfig'

export interface HookEvent {
  event: HookEventName
  ptyId: string
  sessionId?: string
  notificationType?: string
  worktree: string
  ts: number
}

export const EVENT_VERSION = 'wtc1'
export const MAX_LINE = 4096

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SESSION = /^[A-Za-z0-9_-]{1,64}$/
const NTYPE = /^[a-z_]{1,40}$/
// eslint-disable-next-line no-control-regex
const CTRL = /[\x00-\x1f\x7f]/

export function parseEventLine(line: string): HookEvent | null {
  if (line.length === 0 || line.length > MAX_LINE) return null
  const f = line.replace(/\r$/, '').split('\t')
  if (f.length !== 7 || f[0] !== EVENT_VERSION) return null
  const [, ts, event, ptyId, session, ntype, worktree] = f
  if (!/^\d{9,13}$/.test(ts)) return null
  if (!(HOOK_EVENTS as readonly string[]).includes(event)) return null
  if (!UUID.test(ptyId)) return null
  if (session !== '-' && !SESSION.test(session)) return null
  if (ntype !== '-' && !NTYPE.test(ntype)) return null
  if (!worktree.startsWith('/') || worktree.length > 1024 || CTRL.test(worktree)) return null
  return {
    event: event as HookEventName,
    ptyId: ptyId.toLowerCase(),
    sessionId: session === '-' ? undefined : session,
    notificationType: ntype === '-' ? undefined : ntype,
    worktree,
    ts: Number(ts)
  }
}

/**
 * Incremental line splitter for an append-only stream that may be read in arbitrary chunks. Keeps a bounded
 * partial line between reads; oversized garbage is dropped rather than buffered.
 */
export class EventStream {
  private partial = ''
  private skipping = false
  /** Lines that did not parse (garbage, other versions, truncated). Only a count; content is never kept. */
  rejected = 0

  feed(chunk: string): HookEvent[] {
    const out: HookEvent[] = []
    const parts = (this.partial + chunk).split('\n')
    this.partial = parts.pop() ?? ''
    for (const line of parts) {
      if (this.skipping) {
        this.skipping = false // the tail of an oversized line we already gave up on
        continue
      }
      const ev = parseEventLine(line)
      if (ev) out.push(ev)
      else if (line.trim() !== '') this.rejected++
    }
    if (this.partial.length > MAX_LINE) {
      this.partial = ''
      this.skipping = true
      this.rejected++
    }
    return out
  }

  reset(): void {
    this.partial = ''
    this.skipping = false
  }
}

/** Single-quote for POSIX sh. */
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

/**
 * The hook script the app writes (and the install dialog shows verbatim). Properties, all enforced by tests:
 *  - appends one line to the events file and prints nothing; always exits 0 (never blocks or fails Claude);
 *  - does nothing unless WT_CLAUDE_PTY is set (i.e. outside wt-claude terminals it is a no-op);
 *  - reads at most 64 KB of the JSON on stdin, and only pulls `session_id` (anchored at the start of the
 *    document, so prompt text cannot spoof it) and `notification_type` out of it; no prompt, message,
 *    transcript path or tool input is ever written;
 *  - no network, no eval, no execution of anything it reads. The event name is our own argument.
 */
export function hookScript(eventsFile: string): string {
  return `#!/bin/sh
# ${HOOK_SCRIPT_NAME}: written by wt-claude. Opt-in Claude Code status hook.
# Appends ONE line (event name, terminal id, session id, worktree, time) to wt-claude's own events file.
# No prompt/transcript content, no network, always exits 0. A no-op outside wt-claude terminals.
EVENTS=${q(eventsFile)}
EV="$1"
[ -n "$WT_CLAUDE_PTY" ] || exit 0
[ -n "$CLAUDE_PROJECT_DIR" ] || exit 0
IN=$(head -c 65536 2>/dev/null)
SID=$(printf '%s' "$IN" | sed -n 's/^{ *"session_id" *: *"\\([A-Za-z0-9_-]\\{1,64\\}\\)".*/\\1/p' | head -n 1)
NT=-
if [ "$EV" = "Notification" ]; then
  NT=$(printf '%s' "$IN" | sed -n 's/.*"notification_type" *: *"\\([a-z_]\\{1,40\\}\\)".*/\\1/p' | tail -n 1)
fi
printf 'wtc1\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$(date +%s)" "$EV" "$WT_CLAUDE_PTY" "\${SID:--}" "\${NT:--}" "$CLAUDE_PROJECT_DIR" 2>/dev/null >> "$EVENTS"
exit 0
`
}
