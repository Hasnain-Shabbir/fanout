import type { ChatMenu } from '@shared/chat'

export interface Suggestion {
  /** The whole draft after picking this row. */
  insert: string
  label: string
  description: string
}

const MAX_ROWS = 50

/** The rows of the `/` menu for this draft; empty means the menu is closed. */
export function suggestions(draft: string, menu: ChatMenu): Suggestion[] {
  const model = /^\/model +(\S*)$/i.exec(draft)
  if (model) {
    const q = model[1].toLowerCase()
    return menu.models
      .filter((m) => m.value.toLowerCase().includes(q) || m.label.toLowerCase().includes(q))
      .map((m) => ({ insert: `/model ${m.value}`, label: m.label, description: m.description }))
  }
  const command = /^\/(\S*)$/.exec(draft)
  if (!command) return []
  const q = command[1].toLowerCase()
  const rank = (name: string) => (name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3)
  return menu.commands
    .map((c) => ({ c, r: rank(c.name.toLowerCase()) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || a.c.name.localeCompare(b.c.name))
    .slice(0, MAX_ROWS)
    .map(({ c }) => ({ insert: c.argumentHint ? `/${c.name} ` : `/${c.name}`, label: `/${c.name}${c.argumentHint ? ` ${c.argumentHint}` : ''}`, description: c.description }))
}
