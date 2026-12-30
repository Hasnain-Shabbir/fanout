import type { Group, PtyStatus, WorktreeGitStatus } from '@shared/types'

/** Same ranking as the rest of the app (kept local so this file stays importable from tests without the @shared alias): needs-input > working > idle > exited. */
const RANK: Record<PtyStatus, number> = { 'needs-input': 3, working: 2, idle: 1, exited: 0 }
const best = (list: PtyStatus[]): PtyStatus | null => list.reduce<PtyStatus | null>((a, s) => (a === null || RANK[s] > RANK[a] ? s : a), null)

export interface GroupTerm {
  id: string
  projectId: string
  worktreePath: string
  kind: 'claude' | 'shell' | 'chat' | 'diff' | 'reply' | 'files' | 'gfiles'
  groupId?: string
}

export interface MemberSummary {
  role: string
  /** Most urgent status among this member's group sessions; null when none is running. */
  status: PtyStatus | null
  running: boolean
  /** The member's worktree is no longer listed. */
  missing: boolean
  dirty: number
}

export interface GroupSummary {
  overall: PtyStatus | null
  dirty: number
  members: MemberSummary[]
  /** One line for the sidebar: "Frontend working · Backend needs input". */
  line: string
}

const WORD: Record<PtyStatus, string> = { 'needs-input': 'needs input', working: 'working', idle: 'idle', exited: 'ended' }

/**
 * Combined status of a group: for each member, the status of the group's Claude sessions in that worktree (not other sessions
 * of the same worktree), and the most urgent one overall. Pure.
 */
export function summarizeGroup(g: Group, terms: GroupTerm[], pty: Record<string, PtyStatus>, git: Record<string, Record<string, WorktreeGitStatus>>, isKnown: (projectId: string, path: string) => boolean): GroupSummary {
  const members: MemberSummary[] = g.members.map((m) => {
    const live = terms.filter((t) => t.groupId === g.id && t.kind === 'claude' && t.projectId === m.projectId && t.worktreePath === m.worktreePath)
    // A session that has no status yet (just started) counts as idle rather than "not running".
    const status = best(live.map((t) => pty[t.id] ?? 'idle'))
    return { role: m.role, status, running: live.length > 0, missing: !isKnown(m.projectId, m.worktreePath), dirty: git[m.projectId]?.[m.worktreePath]?.dirty ?? 0 }
  })
  const overall = best(members.flatMap((m) => (m.status ? [m.status] : [])))
  const line = members.map((m) => `${m.role} ${m.missing ? 'missing' : m.status ? WORD[m.status] : 'not running'}`).join(' · ')
  return { overall, dirty: members.reduce((a, m) => a + m.dirty, 0), members, line }
}
