import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { DiffFile } from '../../shared/types'
import { git } from './git'

/** `status:blob` per changed file, from the working tree. Links and folders are not read; a gone file keeps its status. */
export async function fileSignatures(wtPath: string, files: readonly DiffFile[]): Promise<Map<string, string>> {
  const regular = files.filter((f) => {
    try {
      return lstatSync(join(wtPath, f.path)).isFile()
    } catch {
      return false
    }
  })
  const hashes = regular.length ? (await git(['--no-optional-locks', 'hash-object', '--', ...regular.map((f) => f.path)], wtPath)).split('\n') : []
  const byPath = new Map(regular.map((f, i) => [f.path, hashes[i]]))
  return new Map(files.map((f) => [f.path, `${f.status}:${byPath.get(f.path) ?? ''}`]))
}
