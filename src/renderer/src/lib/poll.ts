/** How often git and dev servers are checked while another app has focus. */
export const AWAY_POLL_MS = 60000

/** Whether a poll tick should read now. Half a second of slack so timer jitter does not skip a whole tick. Pure. */
export function pollDue(focused: boolean, now: number, last: number, pollMs: number): boolean {
  return now - last >= (focused ? pollMs : Math.max(AWAY_POLL_MS, pollMs)) - 500
}
