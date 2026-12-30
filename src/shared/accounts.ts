import type { ClaudeAccount } from './types'

export const MAX_ACCOUNTS = 10
const MAX_NAME = 24
const MAX_DIR = 500
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export function validateAccountName(v: unknown): Result<string> {
  const t = typeof v === 'string' ? v.trim() : ''
  if (!t) return { ok: false, error: 'Every account needs a name' }
  if (t.length > MAX_NAME || CONTROL.test(t) || t.includes('=')) return { ok: false, error: `Account names are at most ${MAX_NAME} characters, without "="` }
  return { ok: true, value: t }
}

export function validateAccounts(v: unknown): Result<ClaudeAccount[]> {
  if (!Array.isArray(v)) return { ok: false, error: 'Accounts must be a list' }
  if (v.length > MAX_ACCOUNTS) return { ok: false, error: `At most ${MAX_ACCOUNTS} accounts` }
  const out: ClaudeAccount[] = []
  for (const a of v as Partial<ClaudeAccount>[]) {
    const name = validateAccountName(a?.name)
    if (!name.ok) return name
    const dir = typeof a.configDir === 'string' ? a.configDir.trim() : ''
    if (dir.length > MAX_DIR || CONTROL.test(dir) || !(dir.startsWith('/') || dir.startsWith('~/'))) return { ok: false, error: `${name.value}: the folder must be a path starting with / or ~/` }
    const configDir = dir.replace(/\/+$/, '')
    if (!configDir || configDir === '~') return { ok: false, error: `${name.value}: choose a folder of its own, not the home or root folder` }
    if (out.some((x) => x.name === name.value)) return { ok: false, error: `Two accounts are called "${name.value}"` }
    out.push({ name: name.value, configDir })
  }
  return { ok: true, value: out }
}

export const expandHome = (path: string, home: string): string => (path.startsWith('~/') ? `${home}${path.slice(1)}` : path)

/** The account a project uses; `undefined` = the default login. Throws rather than falling back to another account. */
export function accountFor(accounts: ClaudeAccount[], name: string | undefined): ClaudeAccount | undefined {
  if (!name) return undefined
  const found = accounts.find((a) => a.name === name)
  if (!found) throw new Error(`The Claude account "${name}" no longer exists. Pick one in Project settings.`)
  return found
}
