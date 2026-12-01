/** A group's own folder under <data>/groups/<slug>. Pure Node (no Electron). The slug is validated here, never trusted. */
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ADR_README, BRIEF_TEMPLATE, CONTRACT_TEMPLATE, GROUP_SLUG_RE, IMPLEMENTED_TEMPLATE, LOG_TEMPLATE, groupDoc, type RoleLine } from '../../shared/groupTemplates'

export const groupsRoot = (dataDir: string) => join(dataDir, 'groups')

/** `<data>/groups/<slug>`; throws for anything that is not a plain slug (so a bad value can never escape the groups folder). */
export function groupDirOf(dataDir: string, slug: string): string {
  if (typeof slug !== 'string' || !GROUP_SLUG_RE.test(slug)) throw new Error('Invalid group folder name')
  return join(groupsRoot(dataDir), slug)
}

/** Create the folder and the starter files. Existing files are never overwritten, so this is safe to call again. */
export function scaffoldGroupFolder(dir: string, name: string, roles: RoleLine[]): string[] {
  mkdirSync(join(dir, 'decisions'), { recursive: true })
  const created: string[] = []
  const put = (rel: string, content: string) => {
    const p = join(dir, rel)
    if (existsSync(p)) return
    writeFileSync(p, content, { flag: 'wx' })
    created.push(rel)
  }
  put('GROUP.md', groupDoc({ name }, roles))
  put('BRIEF.md', BRIEF_TEMPLATE)
  put('IMPLEMENTED.md', IMPLEMENTED_TEMPLATE)
  put('CONTRACT.md', CONTRACT_TEMPLATE)
  put('LOG.md', LOG_TEMPLATE)
  put('decisions/README.md', ADR_README)
  return created
}

/** Rewrite GROUP.md (names/members changed). It is generated, unlike the living documents next to it. */
export function writeGroupDoc(dir: string, name: string, roles: RoleLine[]): void {
  writeFileSync(join(dir, 'GROUP.md'), groupDoc({ name }, roles))
}

/** Delete a group's folder. Only `<data>/groups/<valid slug>`, and never through a symlink. */
export function removeGroupFolder(dataDir: string, slug: string): boolean {
  const dir = groupDirOf(dataDir, slug)
  if (!existsSync(dir)) return false
  if (lstatSync(dir).isSymbolicLink()) throw new Error('The group folder is a symlink; refusing to delete it')
  if (!resolve(dir).startsWith(resolve(groupsRoot(dataDir)) + '/')) throw new Error('Not inside the groups folder')
  rmSync(dir, { recursive: true, force: true })
  return true
}

export interface AdrCopyResult {
  copied: string[]
  /** Already present in the destination (never overwritten). */
  skipped: string[]
}

/**
 * Copy the group's ADRs (decisions/*.md except the README) into a folder the user chose. Plain fs: regular files only (no
 * symlinks), COPYFILE_EXCL so nothing existing is overwritten. This is the one thing meant to outlive the group.
 */
export function copyAdrs(groupDir: string, destDir: string): AdrCopyResult {
  const src = join(groupDir, 'decisions')
  const res: AdrCopyResult = { copied: [], skipped: [] }
  if (!existsSync(src)) return res
  const dest = resolve(destDir)
  if (resolve(src) === dest) throw new Error('Choose a folder outside the group')
  for (const name of readdirSync(src).sort()) {
    if (!/\.md$/i.test(name) || name.toLowerCase() === 'readme.md') continue
    const from = join(src, name)
    if (!lstatSync(from).isFile()) continue // symlinks and folders are never copied
    try {
      copyFileSync(from, join(dest, name), constants.COPYFILE_EXCL)
      res.copied.push(name)
    } catch {
      res.skipped.push(name)
    }
  }
  return res
}
