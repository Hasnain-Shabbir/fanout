/**
 * Model choice for new Claude sessions (`claude --model <name>`). Pure.
 * A name is one of the CLI's aliases or a model id; the strict pattern keeps it a single plain argument
 * (it is also shQuote'd by buildClaudeCommand, like every arg).
 */
export const MODEL_ALIASES = ['opus', 'sonnet', 'haiku'] as const

const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._[\]-]{0,79}$/

/** '' / undefined / null = no choice (Claude's own default). */
export function validateModel(v: unknown): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (v === undefined || v === null) return { ok: true, value: undefined }
  if (typeof v !== 'string') return { ok: false, error: 'Model must be text' }
  const t = v.trim()
  if (!t) return { ok: true, value: undefined }
  if (!MODEL_RE.test(t)) return { ok: false, error: 'Model must be an alias (opus, sonnet, haiku) or a model id: letters, digits, ".", "-", "_", "[", "]"' }
  return { ok: true, value: t }
}

/** The args a session gets: the one-off choice wins over the project default. Both must already be validated. */
export function modelArgs(sessionModel?: string, projectModel?: string): string[] {
  const m = sessionModel || projectModel
  return m ? ['--model', m] : []
}

export const modelLabel = (m: string): string => ((MODEL_ALIASES as readonly string[]).includes(m) ? m[0].toUpperCase() + m.slice(1) : m)
