/**
 * What "Always allow" in a chat remembers for a project. Saved in Fanout's config, never in Claude's settings files.
 * Rules and folders are handed to Claude Code; exact commands are compared here, because `*` in a rule is a wildcard.
 */
export interface ChatAllow {
  /** Claude Code permission rules, such as `Bash(npm test *)`. */
  rules: string[]
  /** Bash commands allowed only when they match character for character. */
  commands: string[]
  /** Folders outside the worktree. */
  folders: string[]
  /** Chats of the project start with "Edit automatically". */
  edits: boolean
}

export type ChatAllowKind = 'rules' | 'commands' | 'folders' | 'edits'

const MAX_ENTRIES = 200
const MAX_LENGTH = 2000

export const emptyAllow = (): ChatAllow => ({ rules: [], commands: [], folders: [], edits: false })

const list = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= MAX_LENGTH))].slice(-MAX_ENTRIES) : [])

export function sanitizeAllow(raw: unknown): ChatAllow {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { rules: list(r.rules), commands: list(r.commands), folders: list(r.folders).filter((f) => f.startsWith('/')), edits: r.edits === true }
}

export const mergeAllow = (a: ChatAllow, b: ChatAllow): ChatAllow => sanitizeAllow({ rules: [...a.rules, ...b.rules], commands: [...a.commands, ...b.commands], folders: [...a.folders, ...b.folders], edits: a.edits || b.edits })

export const removeAllow = (a: ChatAllow, kind: ChatAllowKind, value: string): ChatAllow => (kind === 'edits' ? { ...a, edits: false } : { ...a, [kind]: a[kind].filter((x) => x !== value) })

export const isEmptyAllow = (a: ChatAllow): boolean => !a.edits && !a.rules.length && !a.commands.length && !a.folders.length

/** The settings overlay a running Claude Code takes. */
export const allowSettings = (a: ChatAllow) => ({ permissions: { allow: a.rules, additionalDirectories: a.folders } })

interface Suggestion {
  type: string
  behavior?: string
  rules?: { toolName: string; ruleContent?: string }[]
  directories?: string[]
  mode?: string
}

const short = (s: string, n = 48): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** A rule as a person would say it. */
export function ruleLabel(rule: string): string {
  const m = /^([^(]+)(?:\((.*)\))?$/s.exec(rule)
  const tool = m?.[1] ?? rule
  const content = m?.[2]
  if (tool === 'Bash' && content) return short(content.replace(/ \*$/, ' …'))
  if (tool === 'Read' && content) return `reading ${short(content.replace(/^\/\//, '/').replace(/\/\*\*$/, ''))}`
  if (tool === 'WebFetch' && content?.startsWith('domain:')) return `fetching from ${content.slice(7)}`
  if (tool === 'WebSearch') return 'web search'
  return short(content ? `${tool} ${content}` : tool)
}

/** What "Always allow" would remember for one request, and the button's words; null when there is nothing to remember. */
export function offerAllow(toolName: string, input: Record<string, unknown>, suggestions: readonly Suggestion[], cwd: string): { label: string; add: ChatAllow } | null {
  const bash = toolName === 'Bash'
  const rules: string[] = []
  const folders: string[] = []
  let edits = false
  for (const s of suggestions) {
    if (s.type === 'addRules' && s.behavior === 'allow') {
      for (const r of s.rules ?? []) {
        // A command with its own `*` would become a wider rule than the command shown.
        if (r.toolName === 'Bash' && r.ruleContent?.replace(/ \*$/, '').includes('*')) continue
        rules.push(r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)
      }
    }
    if (s.type === 'addDirectories') folders.push(...(s.directories ?? []).filter((d) => d !== cwd && !d.startsWith(`${cwd}/`)))
    // Only a file tool turns on edits: allowing one command must not allow every edit.
    if (s.type === 'setMode' && s.mode === 'acceptEdits' && !bash) edits = true
  }
  const command = bash && typeof input.command === 'string' && input.command.length <= MAX_LENGTH ? input.command : ''
  const add = sanitizeAllow({ rules, folders, commands: command ? [command] : [], edits })
  if (isEmptyAllow(add)) return null
  const what: string[] = []
  if (add.edits) what.push('all file edits')
  if (bash) {
    const patterns = add.rules.filter((r) => r.endsWith(' *)')).map(ruleLabel)
    if (patterns.length) what.push(patterns.join(', '))
    else if (command) what.push('this exact command')
    else what.push(...add.rules.map(ruleLabel))
  } else what.push(...new Set(add.rules.map(ruleLabel)))
  if (add.folders.length) what.push(`folder ${add.folders.map((f) => short(f)).join(', ')}`)
  return { label: `Always allow ${what.join(' and ')}`, add }
}
