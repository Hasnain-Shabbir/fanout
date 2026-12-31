import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { movedPath } from '../../lib/fileTree'
import { registerEditors } from './editorRegistry'

type Set_<T> = Dispatch<SetStateAction<T>>

interface Args<D> {
  projectId: string
  worktreePath: string
  docsRef: MutableRefObject<Record<string, D>>
  draftsRef: MutableRefObject<Record<string, string>>
  activeRef: MutableRefObject<string | null>
  setDocs: Set_<Record<string, D>>
  setDrafts: Set_<Record<string, string>>
  setTabs: Set_<string[]>
  setActive: Set_<string | null>
  setConflict: (conflict: boolean) => void
  onError: (e: unknown) => void
  onSaved: () => void
}

const under = (path: string, root: string) => movedPath(path, root, root) !== null

/**
 * Keeps the editor's tabs and drafts right when the Explorer changes files: they follow a rename or move; after a move to
 * the Trash clean tabs close and tabs with unsaved edits stay (in `gone`) until saved again or discarded.
 */
export function useExplorerSync<D extends { disk: string; mtimeMs: number }>({ projectId, worktreePath, docsRef, draftsRef, activeRef, setDocs, setDrafts, setTabs, setActive, setConflict, onError, onSaved }: Args<D>) {
  const [gone, setGone] = useState<string[]>([])
  const goneRef = useRef(gone)
  goneRef.current = gone

  useEffect(
    () =>
      registerEditors(`${projectId}::${worktreePath}`, {
        unsavedUnder: (path) => Object.keys(draftsRef.current).filter((p) => under(p, path)),
        moved: (from, to) => {
          const next = (p: string) => movedPath(p, from, to) ?? p
          const rekey = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [next(k), v]))
          setDocs(rekey)
          setDrafts(rekey)
          setTabs((t) => t.map(next))
          setActive((a) => (a === null ? a : next(a)))
          setGone((g) => g.map(next))
        },
        reload: (paths) => {
          for (const path of paths) {
            if (!(path in docsRef.current) || path in draftsRef.current) continue
            void window.api.readFile(projectId, worktreePath, path).then((r) => setDocs((d) => ({ ...d, [path]: { ...d[path], disk: r.content, mtimeMs: r.mtimeMs } })), onError)
          }
        },
        removed: (path) => {
          const drop = Object.keys(docsRef.current).filter((p) => under(p, path) && !(p in draftsRef.current))
          const kept = Object.keys(draftsRef.current).filter((p) => under(p, path))
          setGone((g) => [...new Set([...g, ...kept])])
          setDocs((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !drop.includes(k))))
          setTabs((t) => {
            const left = t.filter((p) => !drop.includes(p))
            if (activeRef.current && drop.includes(activeRef.current)) setActive(left[0] ?? null)
            return left
          })
        }
      }),
    [projectId, worktreePath, docsRef, draftsRef, activeRef, setDocs, setDrafts, setTabs, setActive, onError]
  )

  /** Write a trashed file's unsaved text back as a new file. If something took its name, the usual conflict bar decides. */
  const restore = async (path: string) => {
    const content = draftsRef.current[path]
    if (content === undefined) return
    try {
      await window.api.createFile(projectId, worktreePath, path, content)
      const r = await window.api.readFile(projectId, worktreePath, path)
      setDocs((d) => ({ ...d, [path]: { ...d[path], disk: r.content, mtimeMs: r.mtimeMs } }))
      setDrafts(({ [path]: _d, ...rest }) => rest)
      setGone((g) => g.filter((p) => p !== path))
      onSaved()
    } catch (e) {
      if (String(e).includes('already exists')) {
        setGone((g) => g.filter((p) => p !== path))
        setConflict(true)
      } else onError(e)
    }
  }

  return { gone, setGone, restore }
}
