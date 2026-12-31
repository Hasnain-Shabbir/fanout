import type { DiffStatus } from '@shared/types'

export interface TreeNode {
  name: string
  path: string // relative, '/'-separated
  dir: boolean
  children: TreeNode[]
}

/** Build a folder tree from relative file paths. Folders first, then files, each A-Z (case-insensitive). */
export function buildTree(paths: string[], dirs: string[] = []): TreeNode {
  const root: TreeNode = { name: '', path: '', dir: true, children: [] }
  const index = new Map<string, TreeNode>([['', root]])
  const entries = [...paths.map((p) => [p, false] as const), ...dirs.map((d) => [d, true] as const)]
  for (const [full, isDir] of entries) {
    const parts = full.split('/')
    let parent = root
    for (let i = 0; i < parts.length; i++) {
      const path = parts.slice(0, i + 1).join('/')
      let node = index.get(path)
      if (!node) {
        node = { name: parts[i], path, dir: isDir || i < parts.length - 1, children: [] }
        index.set(path, node)
        parent.children.push(node)
      }
      parent = node
    }
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : a.dir ? -1 : 1))
    n.children.forEach(sort)
  }
  sort(root)
  return root
}

export interface Row {
  node: TreeNode
  depth: number
}

/** Rows to show: a folder's children appear only when it is in `open`. Single-child folder chains stay separate rows (simple, predictable). */
export function visibleRows(root: TreeNode, open: ReadonlySet<string>): Row[] {
  const out: Row[] = []
  const walk = (n: TreeNode, depth: number) => {
    for (const c of n.children) {
      out.push({ node: c, depth })
      if (c.dir && open.has(c.path)) walk(c, depth + 1)
    }
  }
  walk(root, 0)
  return out
}

/** Folders that contain a changed file, so a collapsed folder can still hint "something changed in here". */
export function changedFolders(status: Record<string, DiffStatus>): Set<string> {
  const s = new Set<string>()
  for (const p of Object.keys(status)) {
    const parts = p.split('/')
    for (let i = 1; i < parts.length; i++) s.add(parts.slice(0, i).join('/'))
  }
  return s
}

/** Every folder on the way to these paths (used to expand matches while filtering). */
export function ancestorsOf(paths: string[]): Set<string> {
  const s = new Set<string>()
  for (const p of paths) {
    const parts = p.split('/')
    for (let i = 1; i < parts.length; i++) s.add(parts.slice(0, i).join('/'))
  }
  return s
}

/** Where `path` is after `from` became `to` (the entry itself or anything inside it), or null when it is not affected. */
export function movedPath(path: string, from: string, to: string): string | null {
  if (path === from) return to
  return path.startsWith(`${from}/`) ? to + path.slice(from.length) : null
}

export const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const joinPath = (dir: string, name: string): string => (dir ? `${dir}/${name}` : name)
