/** `.git` in any case: macOS disks are usually case-insensitive, so `.GIT` is the same folder. */
export const isGitName = (name: string): boolean => name.toLowerCase() === '.git'

/** Why a '/'-separated worktree-relative path is not usable for a file operation, or null. Main is the authority. */
export function relPathError(rel: unknown): string | null {
  if (typeof rel !== 'string' || rel.length === 0) return 'Type a name'
  if (rel.length > 1024) return 'That path is too long'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(rel)) return 'Names cannot contain control characters'
  for (const part of rel.split('/')) {
    if (part === '' || part === '.' || part === '..') return 'Names cannot be empty, "." or ".."'
    if (new TextEncoder().encode(part).length > 255) return 'That name is too long'
    if (isGitName(part)) return '.git cannot be touched here'
  }
  return null
}
