import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, Folder, FolderOpen, GitCompare, RefreshCw, Save, X } from 'lucide-react'
import type { DiffStatus, FileList } from '@shared/types'
import { Ico, StatusBadge } from '../../components/ui/primitives'
import { CodeEditor } from './CodeEditor'
import { fuzzyScore } from '../../lib/fuzzy'
import { FileTypeIcon, FolderTypeIcon } from '../../components/ui/MaterialIcon'
import { ancestorsOf, buildTree, changedFolders, visibleRows, type TreeNode } from '../../lib/fileTree'

interface Props {
  projectId: string
  worktreePath: string
  visible: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
  /** Ask to show this file in place (expand its folders, scroll to it, highlight it); `open` also opens it, at `line`. A new object = a new request. */
  reveal?: FilesReveal | null
  /** True while any open file has unsaved edits (closing the tab asks first). */
  onDirtyChange: (dirty: boolean) => void
}

export interface FilesReveal {
  path: string
  n: number
  open?: boolean
  line?: number
}

const CHANGED = 'CHANGED_ON_DISK'
/** One open file: what was on disk when read (and its mtime, which a save is checked against). */
interface Doc {
  disk: string
  mtimeMs: number
}

const ROW_H = 24
const OVERSCAN = 12
const MAX_MATCHES = 400
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** Row colour class per status (the name takes the status colour, like VS Code). */
const NAME_CLASS: Record<DiffStatus, string> = { A: 'fs-a', M: 'fs-m', D: 'fs-d', R: 'fs-m', T: 'fs-m', U: 'fs-a' }

/**
 * Explorer + editor for one worktree, like VS Code's side bar and editor. Left: the file tree (git ls-files, status badges,
 * folders collapsed by default, only visible rows rendered). Right: open files as tabs in a CodeMirror editor. Only existing
 * text files can be edited and saved (`files:read|write`, checked inside the worktree in main; a save is refused if the file
 * changed on disk meanwhile). "Open in editor" still hands the file to VS Code through `link:open`.
 * Re-reads when shown, on focus, on the button and on save: no timers.
 */
export function FilesView({ projectId, worktreePath, visible, rect, onFocusPane, onError, reveal, onDirtyChange }: Props) {
  const [docs, setDocs] = useState<Record<string, Doc>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [tabs, setTabs] = useState<string[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const docsRef = useRef(docs)
  docsRef.current = docs
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts
  const activeRef = useRef(active)
  activeRef.current = active

  const [data, setData] = useState<FileList | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [changedOnly, setChangedOnly] = useState(false)
  const seenChanged = useRef(new Set<string>()) // changed files whose folders were already opened for the user
  const pendingScroll = useRef<string | null>(null)
  const reloaded = useRef(0)
  const opened = useRef(0)
  const [goto, setGoto] = useState<{ path: string; line: number; n: number } | null>(null)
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
    if (reveal.open && opened.current !== reveal.n) {
      // Opening goes through files:read (checked in main), so an ignored file that the tree does not list still opens.
      opened.current = reveal.n
      void openFile(reveal.path).then(() => setGoto(reveal.line ? { path: reveal.path, line: reveal.line, n: reveal.n } : null))
    }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const openInVsCode = (path: string) => void window.api.openLink(projectId, worktreePath, { path }).catch(onError)

  const anyDirty = Object.keys(drafts).length > 0
  useEffect(() => onDirtyChange(anyDirty), [anyDirty, onDirtyChange])
  const dropDraft = (path: string) => setDrafts(({ [path]: _d, ...rest }) => rest)

  const openFile = async (path: string) => {
    setConflict(false)
    if (docsRef.current[path]) {
      setActive(path)
      return
    }
    try {
      const r = await window.api.readFile(projectId, worktreePath, path)
      setDocs((d) => ({ ...d, [path]: { disk: r.content, mtimeMs: r.mtimeMs } }))
      setTabs((t) => (t.includes(path) ? t : [...t, path]))
      setActive(path)
    } catch (e) {
      onError(e) // binary, too large or outside the worktree: "Open in editor" is still available from the row menu of VS Code
    }
  }

  const closeTab = (path: string) => {
    if (path in draftsRef.current && !window.confirm(`${path} has unsaved edits. Close it and lose them?`)) return
    dropDraft(path)
    setDocs(({ [path]: _d, ...rest }) => rest)
    setTabs((t) => {
      const i = t.indexOf(path)
      const next = t.filter((x) => x !== path)
      if (activeRef.current === path) setActive(next[Math.min(i, next.length - 1)] ?? null)
      return next
    })
    setConflict(false)
  }

  const doc = active ? docs[active] : undefined
  const text = active && doc ? (drafts[active] ?? doc.disk) : ''
  const unsaved = !!active && !!doc && active in drafts

  const save = async (force = false) => {
    const path = activeRef.current
    const d = path ? docsRef.current[path] : undefined
    if (!path || !d || !(path in draftsRef.current)) return
    const content = draftsRef.current[path]
    setBusy(true)
    try {
      const mtimeMs = await window.api.writeFile(projectId, worktreePath, path, content, d.mtimeMs, force)
      setDocs((all) => ({ ...all, [path]: { disk: content, mtimeMs } }))
      dropDraft(path)
      setConflict(false)
      void load() // a saved file can change its git status
    } catch (e) {
      if (errMsg(e).includes(CHANGED)) setConflict(true)
      else onError(e)
    } finally {
      setBusy(false)
    }
  }

  const reloadActive = async () => {
    const path = activeRef.current
    if (!path) return
    try {
      const r = await window.api.readFile(projectId, worktreePath, path)
      setDocs((all) => ({ ...all, [path]: { disk: r.content, mtimeMs: r.mtimeMs } }))
      dropDraft(path)
      setConflict(false)
    } catch (e) {
      onError(e)
    }
  }

  // A session may have written the open file: pick that up when the tab is shown or the window regains focus. Unsaved edits are never replaced silently.
  const syncActive = useCallback(async () => {
    const path = activeRef.current
    const d = path ? docsRef.current[path] : undefined
    if (!path || !d) return
    try {
      const r = await window.api.readFile(projectId, worktreePath, path)
      if (r.mtimeMs === d.mtimeMs) return
      if (path in draftsRef.current) setConflict(true)
      else setDocs((all) => ({ ...all, [path]: { disk: r.content, mtimeMs: r.mtimeMs } }))
    } catch {
      /* deleted or unreadable: leave the open copy, a save will report it */
    }
  }, [projectId, worktreePath])

  useEffect(() => {
    if (!visible) return
    void syncActive()
    window.addEventListener('focus', syncActive)
    return () => window.removeEventListener('focus', syncActive)
  }, [visible, syncActive])
  const expandAll = () => setOpen(ancestorsOf(data?.paths ?? []))

  const fileRow = (name: string, path: string, depth: number, dirPart?: string) => {
    const st = status[path]
    return (
      <div key={path} className={`fv-row ${st ? `fv-changed ${NAME_CLASS[st]}` : ''} ${selected === path ? 'fv-sel' : ''}`} style={{ paddingLeft: 8 + depth * 14 + 16 }} data-testid="fv-file" data-path={path} data-selected={selected === path} title={path} onClick={() => { setSelected(path); void openFile(path) }}>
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
    <div className="filesview fv-split" data-testid="files-view" data-visible={visible} style={style} onMouseDown={onFocusPane}>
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
      <div className="fv-main" data-testid="fv-main">
        {tabs.length > 0 && (
          <div className="fv-tabs" role="tablist">
            {tabs.map((path) => (
              <div key={path} role="tab" aria-selected={active === path} className={`fv-tab ${active === path ? 'on' : ''}`} data-testid="fv-tab" data-path={path} title={path} onClick={() => { setActive(path); setConflict(false); setSelected(path) }}>
                <FileTypeIcon name={path.slice(path.lastIndexOf('/') + 1)} size={14} />
                <span className="fv-tab-name">{path.slice(path.lastIndexOf('/') + 1)}</span>
                {path in drafts ? <span className="fv-dot" title="Unsaved changes" data-testid="fv-tab-dirty" /> : null}
                <button type="button" className="fv-tab-x" aria-label={`Close ${path}`} data-testid="fv-tab-close" onClick={(e) => { e.stopPropagation(); closeTab(path) }}><Ico as={X} size={12} /></button>
              </div>
            ))}
          </div>
        )}
        {active && doc ? (
          <>
            <div className="diff-bar">
              <span className="diff-sum"><code>{active}</code>{unsaved ? ' · unsaved' : ''}</span>
              <span className="diff-bar-actions">
                <button type="button" className="gf-btn" title="Save (⌘S)" data-testid="fv-save" disabled={!unsaved || busy} onClick={() => void save()}><Ico as={Save} size={13} /> Save</button>
                <button type="button" className="gf-btn" title="Open this file in your code editor" data-testid="fv-open-vscode" onClick={() => openInVsCode(active)}><Ico as={ExternalLink} size={13} /></button>
              </span>
            </div>
            {conflict && (
              <div className="gf-conflict" role="alert" data-testid="fv-conflict">
                <span>This file changed on disk (a session or another editor wrote it).</span>
                <button type="button" className="gf-btn" data-testid="fv-reload" onClick={() => void reloadActive()}>Reload (drop my edits)</button>
                <button type="button" className="gf-btn" data-testid="fv-overwrite" onClick={() => void save(true)}>Overwrite</button>
              </div>
            )}
            <div className="fv-editor">
              <CodeEditor
                key={active}
                path={active}
                value={text}
                onChange={(v) => setDrafts(({ [active]: _d, ...rest }) => (v === doc.disk ? rest : { ...rest, [active]: v }))}
                onSave={() => void save()}
                goto={goto?.path === active ? goto : null}
              />
            </div>
          </>
        ) : (
          <div className="hint" style={{ padding: 16 }}>Pick a file in the tree to read or edit it here. ⌘S saves. It is a quick look at your worktrees, not a replacement for your editor.</div>
        )}
      </div>
    </div>
  )
}
