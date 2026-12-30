import { activateTerm, addTab, collapseEmpty, focusedTerm, initialLayout, removeTerm, type Layout } from './panes'

/** Each space has its own screen (a pane layout). `''` is the screen of projects outside any space. Pure. */
export type Screens = Record<string, Layout>

/**
 * Put every tab on the screen it belongs to (after projects moved between spaces or a space was removed).
 * `homeOf` returns a terminal's screen; what each screen was focused on stays focused.
 */
export function rehome(screens: Screens, homeOf: (termId: string) => string): Screens {
  const out: Screens = { ...screens }
  const moves: { id: string; from: string; to: string }[] = []
  for (const [key, l] of Object.entries(screens)) {
    for (const pane of Object.values(l.panes)) {
      for (const id of pane.tabs) if (homeOf(id) !== key) moves.push({ id, from: key, to: homeOf(id) })
    }
  }
  for (const m of moves) out[m.from] = collapseEmpty(removeTerm(out[m.from], m.id))
  for (const m of moves) {
    const target = out[m.to] ?? initialLayout()
    const was = focusedTerm(target)
    const added = addTab(target, m.id)
    out[m.to] = was ? activateTerm(added, was) : added
  }
  return out
}
