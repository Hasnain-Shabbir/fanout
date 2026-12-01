/**
 * `.code-workspace` generation (spec 4.6). PURE: no fs, no Electron. Main feeds it worktree paths that came
 * from git's own worktree list and decides where the file may be written.
 */

export interface WorkspaceFolder {
  /** Absolute worktree path (from `git worktree list`). */
  path: string
  /** Label shown by VS Code, e.g. "saas-frontend / auth". */
  name: string
}

export const WORKSPACE_EXT = '.code-workspace'
export const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,59}$/

export function validateWorkspaceName(name: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof name !== 'string') return { ok: false, error: 'Name is required' }
  const v = name.trim().replace(/\.code-workspace$/i, '')
  if (!NAME_RE.test(v) || v.endsWith('.') || v.includes('..')) return { ok: false, error: 'Use letters, digits, space, dot, dash or underscore (max 60), starting with a letter or digit' }
  return { ok: true, value: v }
}

export const workspaceFileName = (name: string) => `${name}${WORKSPACE_EXT}`

export function validateFolders(folders: WorkspaceFolder[]): string | null {
  if (!Array.isArray(folders) || folders.length < 2) return 'Choose at least two worktrees'
  if (folders.length > 12) return 'At most 12 worktrees per workspace'
  const seen = new Set<string>()
  for (const f of folders) {
    if (!f || typeof f.path !== 'string' || !f.path.startsWith('/')) return 'Worktree paths must be absolute'
    if (seen.has(f.path)) return 'The same worktree was chosen twice'
    seen.add(f.path)
  }
  return null
}

/** Text of the workspace file: absolute folder paths (so it works wherever the file lives), 2-space JSON. */
export function buildWorkspace(folders: WorkspaceFolder[]): string {
  const err = validateFolders(folders)
  if (err) throw new Error(err)
  // Disambiguate identical labels (two repos both on branch "auth" is the expected case, but "a / auth" differs anyway).
  const names = new Map<string, number>()
  const unique = folders.map((f) => {
    const n = (names.get(f.name) ?? 0) + 1
    names.set(f.name, n)
    return { path: f.path, name: n > 1 ? `${f.name} (${n})` : f.name }
  })
  return JSON.stringify({ folders: unique, settings: {} }, null, 2) + '\n'
}
