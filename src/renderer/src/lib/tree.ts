import type { Project, Worktree } from '@shared/types'

export interface Section {
  /** null = an ungrouped project (rendered at top level) */
  group: string | null
  projects: Project[]
}

export const groupKey = (g: string) => `group:${g}`

/** Groups appear where their first project appears; ungrouped projects stay in place. */
export function groupSections(projects: Project[]): Section[] {
  const out: Section[] = []
  const byGroup = new Map<string, Section>()
  for (const p of projects) {
    const g = p.group?.trim()
    if (!g) {
      out.push({ group: null, projects: [p] })
      continue
    }
    let s = byGroup.get(g)
    if (!s) {
      s = { group: g, projects: [] }
      byGroup.set(g, s)
      out.push(s)
    }
    s.projects.push(p)
  }
  return out
}

export interface Visible {
  p: Project
  wt: Worktree
}

/** Worktrees currently shown in the sidebar, in order (collapsed projects/groups are skipped). */
export function visibleWorktrees(projects: Project[], worktrees: Record<string, Worktree[]>, collapsed: Record<string, boolean>): Visible[] {
  const out: Visible[] = []
  for (const s of groupSections(projects)) {
    if (s.group && collapsed[groupKey(s.group)]) continue
    for (const p of s.projects) {
      if (collapsed[p.id]) continue
      for (const wt of worktrees[p.id] ?? []) out.push({ p, wt })
    }
  }
  return out
}

/** Is this project's worktree list on screen (so its git status is worth polling)? */
export function isProjectVisible(p: Project, collapsed: Record<string, boolean>): boolean {
  return !collapsed[p.id] && !(p.group && collapsed[groupKey(p.group.trim())])
}

/** Next/previous index with wrap-around; -1 current => first (next) or last (prev). */
export function cycleIndex(current: number, length: number, dir: 1 | -1): number {
  if (length === 0) return -1
  if (current < 0) return dir === 1 ? 0 : length - 1
  return (current + dir + length) % length
}
