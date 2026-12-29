import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderOpen, GitCompare, RefreshCw } from 'lucide-react'
import type { DiffStatus, FileList } from '@shared/types'
import { Ico, StatusBadge } from '../../components/ui/primitives'
import { FileTypeIcon, FolderTypeIcon } from '../../components/ui/MaterialIcon'
import { fuzzyScore } from '../../lib/fuzzy'
import { ancestorsOf, buildTree, changedFolders, visibleRows, type TreeNode } from '../../lib/fileTree'
import type { FilesReveal } from './FilesView'

interface Props {
  projectId: string
  worktreePath: string
  /** The file open in the editor, highlighted in the tree. */
  current: string | null
  reveal: FilesReveal | null
  /** A new value re-reads the list (git status moved, or a file was saved). */
  refreshKey: string
  onOpen: (path: string) => void
  onError: (e: unknown) => void
}

const ROW_H = 24
const OVERSCAN = 12
const MAX_MATCHES = 400
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** Row colour class per status (the name takes the status colour, like VS Code). */
const NAME_CLASS: Record<DiffStatus, string> = { A: 'fs-a', M: 'fs-m', D: 'fs-d', R: 'fs-m', T: 'fs-m', U: 'fs-a' }

/** Expanded folders per worktree, so switching worktrees (or sidebar views) does not fold everything again. */
const memory = new Map<string, { open: Set<string>; seen: Set<string> }>()

/** The explorer of one worktree: git ls-files with status badges, only visible rows rendered. Mount with a key per worktree. */
export function FileTree({ projectId, worktreePath, current, reveal, refreshKey, onOpen, onError }: Props) {
  const key = `${projectId}::${worktreePath}`
  const [saved] = useState(() => memory.get(key) ?? { open: new Set<string>(), seen: new Set<string>() })
  const [data, setData] = useState<FileList | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<Set<string>>(saved.open)
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(current)
  const [changedOnly, setChangedOnly] = useState(false)
  const seenChanged = useRef(saved.seen) // changed files whose folders were already opened for the user
  const pendingScroll = useRef<string | null>(null)
  const reloaded = useRef(0)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  const seq = useRef(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    memory.set(key, { open, seen: seenChanged.current })
  }, [key, open])
  useEffect(() => setSelected(current), [current])

  const load = useCallback(async () => {
    const my = ++seq.current
    setLoading(true)
    try {
      const r = await window.api.listFiles(projectId, worktreePath)
      if (my === seq.current) setData(r)
    } catch (e) {
      if (my === seq.current) onError(errMsg(e))
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [projectId, worktreePath, onError])

  useEffect(() => {
    void load()
  }, [load, refreshKey])
  useEffect(() => window.api.onFocus(() => void load()), [load])

  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setHeight(el.clientHeight || 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const status = data?.status ?? {}

  // Where did the new work land? Folders that hold a changed or new file open by themselves, once per file (so a later
  // refresh opens the folders of files that appeared since, without re-opening what you closed).
  useEffect(() => {
    if (!data) return
    const fresh = Object.keys(data.status).filter((p) => !seenChanged.current.has(p))
    if (fresh.length === 0) return
    fresh.forEach((p) => seenChanged.current.add(p))
    const folders = ancestorsOf(fresh)
    setOpen((o) => (o.size === 0 || [...folders].some((f) => !o.has(f)) ? new Set([...o, ...folders]) : o))
  }, [data])

  const treePaths = useMemo(() => (changedOnly && data ? data.paths.filter((p) => data.status[p]) : (data?.paths ?? [])), [data, changedOnly])
  const tree = useMemo(() => buildTree(treePaths), [treePaths])
  const shownOpen = useMemo(() => (changedOnly ? ancestorsOf(treePaths) : open), [changedOnly, treePaths, open])
  const dirty = useMemo(() => changedFolders(status), [status])

  const q = filter.trim()
  const matches = useMemo(() => {
    if (!q || !data) return null
    const scored: { p: string; s: number }[] = []
    for (const p of data.paths) {
      const s = fuzzyScore(q, p)
      if (s !== null) scored.push({ p, s })
    }
    scored.sort((a, b) => b.s - a.s)
    return { list: scored.slice(0, MAX_MATCHES).map((x) => x.p), total: scored.length }
  }, [q, data])

  const rows = useMemo(() => (matches ? [] : visibleRows(tree, shownOpen)), [matches, tree, shownOpen])
  const count = matches ? matches.list.length : rows.length
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN)
  const last = Math.min(count, Math.ceil((scrollTop + height) / ROW_H) + OVERSCAN)

  useEffect(() => {
    if (!reveal || !data) return
    if (!data.paths.includes(reveal.path)) {
      // The file may be newer than the list we hold: re-read once for this request.
      if (reloaded.current !== reveal.n) {
        reloaded.current = reveal.n
        void load()
      }
      return
    }
    setFilter('')
    setChangedOnly(false)
    setOpen((o) => new Set([...o, ...ancestorsOf([reveal.path])]))
    setSelected(reveal.path)
    pendingScroll.current = reveal.path
  }, [reveal, data, load])

  useEffect(() => {
    const target = pendingScroll.current
    if (!target || matches) return
    const i = rows.findIndex((r) => r.node.path === target)
    if (i < 0) return
    pendingScroll.current = null
    const top = Math.max(0, i * ROW_H - height / 2 + ROW_H)
    if (box.current) box.current.scrollTop = top
    setScrollTop(top)
  }, [rows, matches, height])

  const toggle = (path: string) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(path)) n.delete(path)
      else n.add(path)
      return n
    })
  const expandAll = () => setOpen(ancestorsOf(data?.paths ?? []))

  const fileRow = (name: string, path: string, depth: number, dirPart?: string) => {
    const st = status[path]
    return (
      <div key={path} className={`fv-row ${st ? `fv-changed ${NAME_CLASS[st]}` : ''} ${selected === path ? 'fv-sel' : ''}`} style={{ paddingLeft: 8 + depth * 14 + 16 }} data-testid="fv-file" data-path={path} data-selected={selected === path} title={path} onClick={() => { setSelected(path); onOpen(path) }}>
        <FileTypeIcon name={name} size={16} />
        <span className={`fv-name ${st === 'D' ? 'fv-del' : ''}`}>{name}</span>
        {dirPart && <span className="fv-dir">{dirPart}</span>}
        {st && <StatusBadge status={st} className="fv-badge" />}
      </div>
    )
  }
  const dirRow = (n: TreeNode, depth: number) => {
    const isOpen = shownOpen.has(n.path)
    return (
      <div key={n.path} className="fv-row fv-folder" style={{ paddingLeft: 8 + depth * 14 }} data-testid="fv-folder" data-path={n.path} onClick={() => !changedOnly && toggle(n.path)}>
        <Ico as={isOpen ? ChevronDown : ChevronRight} size={13} style={{ flex: 'none', opacity: 0.7 }} />
        <FolderTypeIcon name={n.name} open={isOpen} size={16} />
        <span className="fv-name">{n.name}</span>
        {dirty.has(n.path) && <span className="fv-dot" title="Contains changed files" />}
      </div>
    )
  }

  const slice: ReactElement[] = []
  for (let i = first; i < last; i++) {
    let el: ReactElement
    if (matches) {
      const p = matches.list[i]
      const slash = p.lastIndexOf('/')
      el = fileRow(p.slice(slash + 1), p, 0, slash > 0 ? p.slice(0, slash) : undefined)
    } else {
      const { node, depth } = rows[i]
      el = node.dir ? dirRow(node, depth) : fileRow(node.name, node.path, depth)
    }
    slice.push(
      <div key={el.key} className="fv-slot" style={{ top: i * ROW_H, height: ROW_H }}>
        {el}
      </div>
    )
  }

  return (
    <div className="fv-explorer" data-testid="fv-explorer">
      <div className="diff-bar">
        <input className="fv-filter" placeholder="Filter files…" value={filter} data-testid="fv-filter" onChange={(e) => { setFilter(e.target.value); setScrollTop(0); if (box.current) box.current.scrollTop = 0 }} />
        <span className="diff-bar-actions">
          <button type="button" className={`ibtn ${changedOnly ? 'on' : ''}`} title={changedOnly ? 'Showing changed and new files only: click for the full tree' : 'Show only changed and new files, in their folders'} data-testid="fv-changed-only" aria-pressed={changedOnly} disabled={!data || Object.keys(status).length === 0} onClick={() => setChangedOnly((v) => !v)}><Ico as={GitCompare} size={14} filled={changedOnly} /></button>
          <button type="button" className="ibtn" title="Expand all folders" onClick={expandAll} disabled={!data}><Ico as={FolderOpen} size={14} /></button>
          <button type="button" className="ibtn" title="Collapse all folders" onClick={() => setOpen(new Set())} disabled={!data}><Ico as={Folder} size={14} /></button>
          <button type="button" className="ibtn" title="Refresh" data-testid="fv-refresh" onClick={() => void load()}><Ico as={RefreshCw} size={14} className={loading ? 'spin' : ''} /></button>
        </span>
      </div>
      <div className="fv-sum" data-testid="fv-summary">
        {data ? (matches ? `${matches.total} match${matches.total === 1 ? '' : 'es'}${matches.total > MAX_MATCHES ? ` (showing ${MAX_MATCHES})` : ''}` : `${data.paths.length} files${data.truncated ? ' (list capped)' : ''}${Object.keys(status).length ? ` · ${Object.keys(status).length} changed` : ''}`) : loading ? 'Loading…' : ''}
      </div>
      <div className="fv-scroll" ref={box} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        <div style={{ height: count * ROW_H, position: 'relative' }}>{slice}</div>
        {data && count === 0 && <div className="hint" style={{ padding: 12 }}>{matches ? 'No files match.' : 'No files.'}</div>}
      </div>
    </div>
  )
}
