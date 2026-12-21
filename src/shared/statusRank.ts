import type { PtyStatus } from './types'

export const STATUS_LABEL: Record<PtyStatus, string> = { working: 'working', 'needs-input': 'needs input', idle: 'idle', exited: 'exited' }

const RANK: Record<PtyStatus, number> = { 'needs-input': 3, working: 2, idle: 1, exited: 0 }

/** needs-input > working > idle > exited. Empty list => null. */
export function aggregate(statuses: PtyStatus[]): PtyStatus | null {
  let best: PtyStatus | null = null
  for (const s of statuses) if (best === null || RANK[s] > RANK[best]) best = s
  return best
}
