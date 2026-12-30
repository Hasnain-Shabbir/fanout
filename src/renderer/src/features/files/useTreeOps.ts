import { useState, type Dispatch, type DragEvent, type MouseEvent, type SetStateAction } from 'react'
import { ClipboardCopy, Copy, FilePlus, FolderPlus, FolderSearch, Pencil, SquareArrowOutUpRight, Trash2 } from 'lucide-react'
import { relPathError } from '@shared/fileNames'
import type { MenuItem, MenuState } from '../../components/ui/primitives'
import { joinPath, movedPath, parentOf } from '../../lib/fileTree'
import { editorsFor } from './editorRegistry'

export type TreeEdit = { kind: 'file' | 'folder'; dir: string } | { kind: 'rename'; path: string }
/** What a right-click or a drop landed on. `path: ''` is the worktree itself. */
export interface TreeTarget {
  path: string
  dir: boolean
  /** Git still lists it, but it is gone from disk. */
  gone?: boolean
}

const DRAG = 'application/x-fanout-file'

interface Args {
  projectId: string
  worktreePath: string
  onOpen: (path: string) => void
  onError: (e: unknown) => void
  reload: () => Promise<void>
  setOpen: Dispatch<SetStateAction<Set<string>>>
  setSelected: (path: string | null) => void
  /** Leave the filtered or changed-only view, where there is no folder to type a name into. */
  showTree: () => void
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The Explorer's file operations: the right-click menu, the inline name box and dragging. Main checks every path again. */
export function useTreeOps({ projectId, worktreePath, onOpen, onError, reload, setOpen, setSelected, showTree }: Args) {
  const [edit, setEdit] = useState<TreeEdit | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [dropDir, setDropDir] = useState<string | null>(null)
  const editors = () => editorsFor(`${projectId}::${worktreePath}`)

  const run = async (op: () => Promise<unknown>) => {
    try {
      await op()
    } catch (e) {
      onError(errMsg(e))
    }
    await reload()
  }
  const openFolder = (dir: string) => dir && setOpen((o) => new Set([...o, ...dir.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'))]))

  const startNew = (kind: 'file' | 'folder', dir: string) => {
    showTree()
    openFolder(dir)
    setEdit({ kind, dir })
  }
  const startRename = (path: string) => {
    showTree()
    openFolder(parentOf(path))
    setEdit({ kind: 'rename', path })
  }

  const move = (from: string, to: string) =>
    run(async () => {
      await window.api.renameFile(projectId, worktreePath, from, to)
      editors()?.moved(from, to)
      setOpen((o) => new Set([...o].map((p) => movedPath(p, from, to) ?? p)))
      setSelected(to)
    })

  const commit = (typed: string) => {
    const now = edit
    setEdit(null)
    const name = typed.trim()
    if (!now || !name) return
    const bad = relPathError(name) ?? (now.kind === 'rename' && name.includes('/') ? 'Drag a file to move it to another folder' : null)
    if (bad) return onError(bad)
    if (now.kind === 'rename') return void (joinPath(parentOf(now.path), name) !== now.path && move(now.path, joinPath(parentOf(now.path), name)))
    const path = joinPath(now.dir, name)
    void run(async () => {
      if (now.kind === 'folder') await window.api.createFolder(projectId, worktreePath, path)
      else await window.api.createFile(projectId, worktreePath, path)
      openFolder(parentOf(path))
      setSelected(path)
      if (now.kind === 'file') onOpen(path)
    })
  }

  const duplicate = (path: string) => run(async () => setSelected(await window.api.duplicateFile(projectId, worktreePath, path)))

  const trash = (t: TreeTarget) => {
    const unsaved = editors()?.unsavedUnder(t.path) ?? []
    const what = t.dir ? `the folder "${t.path}" and everything in it` : `"${t.path}"`
    const kept = unsaved.length ? `\n\nUnsaved edits stay open in the editor: ${unsaved.join(', ')}` : ''
    if (!window.confirm(`Move ${what} to the Trash?${kept}`)) return
    void run(async () => {
      await window.api.trashFile(projectId, worktreePath, t.path)
      editors()?.removed(t.path)
    })
  }

  const copy = (text: string) => void navigator.clipboard.writeText(text).catch(onError)

  const openMenu = (e: MouseEvent, t: TreeTarget) => {
    e.preventDefault()
    e.stopPropagation()
    const full = t.path ? `${worktreePath}/${t.path}` : worktreePath
    const dir = t.dir ? t.path : parentOf(t.path)
    const paths: MenuItem[] = [
      { label: 'Copy path', icon: ClipboardCopy, testid: 'fm-copy-path', onClick: () => copy(full) },
      ...(t.path ? [{ label: 'Copy relative path', icon: ClipboardCopy, testid: 'fm-copy-rel', onClick: () => copy(t.path) }] : [])
    ]
    const create: MenuItem[] = [
      { label: 'New file…', icon: FilePlus, testid: 'fm-new-file', onClick: () => startNew('file', dir) },
      { label: 'New folder…', icon: FolderPlus, testid: 'fm-new-folder', onClick: () => startNew('folder', dir) }
    ]
    const reveal: MenuItem = { label: 'Reveal in Finder', icon: FolderSearch, testid: 'fm-reveal', onClick: () => void (t.path ? window.api.revealFile(projectId, worktreePath, t.path) : window.api.reveal(projectId, worktreePath)).catch(onError) }
    let items: MenuItem[]
    if (t.gone) items = paths
    else if (!t.path) items = [...create, { sep: true }, ...paths, reveal]
    else
      items = [
        ...(t.dir ? [] : [{ label: 'Open', icon: SquareArrowOutUpRight, testid: 'fm-open', onClick: () => onOpen(t.path) }, { sep: true }]),
        ...create,
        { sep: true },
        { label: 'Rename…', icon: Pencil, testid: 'fm-rename', onClick: () => startRename(t.path) },
        { label: 'Duplicate', icon: Copy, testid: 'fm-duplicate', onClick: () => void duplicate(t.path) },
        { sep: true },
        ...paths,
        reveal,
        { sep: true },
        { label: 'Move to Trash', icon: Trash2, danger: true, testid: 'fm-trash', onClick: () => trash(t) }
      ]
    if (t.path) setSelected(t.path)
    // PopMenu right-aligns to x; shift it so the menu starts at the pointer.
    setMenu({ x: e.clientX + 248, y: e.clientY, items })
  }

  const dragged = (e: DragEvent) => e.dataTransfer.types.includes(DRAG)
  /** Handlers of a row (or of the empty tree, `dir: ''`): drag it, or drop onto the folder it stands for. */
  const drag = (path: string, dir: string) => ({
    draggable: path !== '',
    onDragStart: (e: DragEvent) => {
      e.stopPropagation() // the tree around the rows has these handlers too
      e.dataTransfer.setData(DRAG, path)
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: DragEvent) => {
      if (!dragged(e)) return
      e.preventDefault()
      e.stopPropagation()
      setDropDir(dir)
    },
    onDragEnd: () => setDropDir(null),
    onDrop: (e: DragEvent) => {
      if (!dragged(e)) return
      e.preventDefault()
      e.stopPropagation()
      setDropDir(null)
      const from = e.dataTransfer.getData(DRAG)
      const to = joinPath(dir, from.slice(from.lastIndexOf('/') + 1))
      if (from && to !== from) void move(from, to)
    }
  })

  return { edit, commit, cancel: () => setEdit(null), startNew, menu, closeMenu: () => setMenu(null), openMenu, drag, dropDir, clearDrop: () => setDropDir(null) }
}

export type TreeOps = ReturnType<typeof useTreeOps>
