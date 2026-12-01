import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderOpen, GitCompare, RefreshCw } from 'lucide-react'
import type { DiffStatus, FileList } from '@shared/types'
import { Ico } from './components'
import { fuzzyScore } from './lib/fuzzy'
import { fileIconFor } from './lib/fileIcons'
import { ancestorsOf, buildTree, changedFolders, visibleRows, type TreeNode } from './lib/fileTree'

interface Props {
  projectId: string
  worktreePath: string
  visible: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
  /** Ask to show this file in place (expand its folders, scroll to it, highlight it). A new object = a new request. */
  reveal?: { path: string; n: number } | null
}

const ROW_H = 24
const OVERSCAN = 12
const MAX_MATCHES = 400
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const BADGE: Record<DiffStatus, { t: string; title: string; cls: string }> = {
  A: { t: 'A', title: 'Added', cls: 'fs-a' },
  M: { t: 'M', title: 'Modified', cls: 'fs-m' },
  D: { t: 'D', title: 'Deleted', cls: 'fs-d' },
  R: { t: 'R', title: 'Renamed', cls: 'fs-m' },
  T: { t: 'T', title: 'Type changed', cls: 'fs-m' },
  U: { t: 'U', title: 'Untracked (new)', cls: 'fs-a' }
}

/**
 * Read-only file tree of one worktree: tracked + untracked-not-ignored files (git ls-files), git status badges, folders
 * collapsed by default. Clicking a file opens it in the editor through `link:open` (checked inside the worktree in main).
 * Re-reads when shown or on the button, no timers. Only the visible rows are rendered (fixed row height).
 */
export function FilesView({ projectId, worktreePath, visible, rect, onFocusPane, onError, reveal }: Props) {
  const [data, setData] = useState<FileList | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [changedOnly, setChangedOnly] = useState(false)
  const seenChanged = useRef(new Set<string>()) // changed files whose folders were already opened for the user
  const pendingScroll = useRef<string | null>(null)
  const reloaded = useRef(0)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  const seq = useRef(0)
  const box = useRef<HTMLDivElement>(null)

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
    if (visible) void load()
  }, [visible, load])

  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setHeight(el.clientHeight || 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [visible])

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
  const openFile = (path: string) => void window.api.openLink(projectId, worktreePath, { path }).catch(onError)
  const expandAll = () => setOpen(ancestorsOf(data?.paths ?? []))

  const fileRow = (name: string, path: string, depth: number, dirPart?: string) => {
    const ic = fileIconFor(name)
    const st = status[path]
    return (
      <div key={path} className={`fv-row ${st ? `fv-changed ${BADGE[st].cls}` : ''} ${selected === path ? 'fv-sel' : ''}`} style={{ paddingLeft: 8 + depth * 14 + 16 }} data-testid="fv-file" data-path={path} data-selected={selected === path} title={path} onClick={() => { setSelected(path); openFile(path) }}>
        <Ico as={ic.icon} size={14} style={{ color: ic.color, flex: 'none' }} />
        <span className={`fv-name ${st === 'D' ? 'fv-del' : ''}`}>{name}</span>
        {dirPart && <span className="fv-dir">{dirPart}</span>}
        {st && <span className={`fv-badge ${BADGE[st].cls}`} title={BADGE[st].title}>{BADGE[st].t}</span>}
      </div>
    )
  }
  const dirRow = (n: TreeNode, depth: number) => {
    const isOpen = shownOpen.has(n.path)
    return (
      <div key={n.path} className="fv-row fv-folder" style={{ paddingLeft: 8 + depth * 14 }} data-testid="fv-folder" data-path={n.path} onClick={() => !changedOnly && toggle(n.path)}>
        <Ico as={isOpen ? ChevronDown : ChevronRight} size={13} style={{ flex: 'none', opacity: 0.7 }} />
        <Ico as={isOpen ? FolderOpen : Folder} size={14} style={{ color: '#8fa8d6', flex: 'none' }} />
        <span className="fv-name">{n.name}</span>
        {dirty.has(n.path) && <span className="fv-dot" title="Contains changed files" />}
      </div>
    )
  }

  const style = { ...rect, display: visible ? 'flex' : 'none' } as CSSProperties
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
    <div className="filesview" data-testid="files-view" data-visible={visible} style={style} onMouseDown={onFocusPane}>
      <div className="diff-bar">
        <input className="fv-filter" placeholder="Filter files…" value={filter} data-testid="fv-filter" onChange={(e) => { setFilter(e.target.value); setScrollTop(0); if (box.current) box.current.scrollTop = 0 }} />
        <span className="diff-sum" data-testid="fv-summary">
          {data ? (matches ? `${matches.total} match${matches.total === 1 ? '' : 'es'}${matches.total > MAX_MATCHES ? ` (showing ${MAX_MATCHES})` : ''}` : `${data.paths.length} files${data.truncated ? ' (list capped)' : ''}${Object.keys(status).length ? ` · ${Object.keys(status).length} changed` : ''}`) : loading ? 'Loading…' : ''}
        </span>
        <span className="diff-bar-actions">
          <button type="button" className={`ibtn ${changedOnly ? 'on' : ''}`} title={changedOnly ? 'Showing changed and new files only: click for the full tree' : 'Show only changed and new files, in their folders'} data-testid="fv-changed-only" aria-pressed={changedOnly} disabled={!data || Object.keys(status).length === 0} onClick={() => setChangedOnly((v) => !v)}><Ico as={GitCompare} size={14} filled={changedOnly} /></button>
          <button type="button" className="ibtn" title="Expand all folders" onClick={expandAll} disabled={!data}><Ico as={FolderOpen} size={14} /></button>
          <button type="button" className="ibtn" title="Collapse all folders" onClick={() => setOpen(new Set())} disabled={!data}><Ico as={Folder} size={14} /></button>
          <button type="button" className="ibtn" title="Refresh" data-testid="fv-refresh" onClick={() => void load()}><Ico as={RefreshCw} size={14} className={loading ? 'spin' : ''} /></button>
        </span>
      </div>
      <div className="fv-scroll" ref={box} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        <div style={{ height: count * ROW_H, position: 'relative' }}>{slice}</div>
        {data && count === 0 && <div className="hint" style={{ padding: 12 }}>{matches ? 'No files match.' : 'No files.'}</div>}
      </div>
    </div>
  )
}
