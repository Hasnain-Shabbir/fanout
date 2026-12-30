import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { DiffFile, DiffMode, DiffSummary, FileDiff } from '@shared/types'
import { Ico, StatusBadge } from '../../components/ui/primitives'
import { FileTypeIcon } from '../../components/ui/MaterialIcon'
import { RefreshCw, Copy, Columns2, Rows2, FolderTree, PanelLeft } from 'lucide-react'
import { annotateWordDiff, parsePatch, toSplit, type DiffLine } from '../../lib/diff'
import { applyRanges, highlightLine, languageFor } from '../../lib/syntax'

export interface DiffRequest {
  path: string
  mode: DiffMode
  n: number
}

interface Props {
  /** Show this file (asked from the sidebar, which already lists the files). A new object = a new request. */
  request?: DiffRequest
  projectId: string
  worktreePath: string
  visible: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
  /** Show this file in the worktree's file tree (opens the Files tab, expands its folders). */
  onReveal?: (path: string) => void
  fontFamily: string
  fontSize: number
}

const MAX_RENDER_LINES = 3000
const STATUS_TITLE: Record<DiffFile['status'], string> = { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', T: 'Type changed', U: 'Untracked (new)' }
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Read-only diff of one worktree: changed-file list on the left, the selected file's patch on the right (unified or split). */
export function ChangesView({ projectId, worktreePath, visible, rect, onFocusPane, onError, request, onReveal, fontFamily, fontSize }: Props) {
  const [mode, setMode] = useState<DiffMode>(request?.mode ?? 'changes')
  const [hideList, setHideList] = useState(!!request)
  const [view, setView] = useState<'unified' | 'split'>('unified')
  const [summary, setSummary] = useState<DiffSummary | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [patch, setPatch] = useState<FileDiff | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [filter, setFilter] = useState('')
  const seq = useRef(0) // drops answers to superseded requests
  const selRef = useRef<string | null>(null)
  selRef.current = selected

  const loadFile = useCallback(
    async (m: DiffMode, path: string | null) => {
      const my = ++seq.current
      setShowAll(false)
      if (!path) return setPatch(null)
      try {
        const p = await window.api.diffFile(projectId, worktreePath, m, path)
        if (my === seq.current) setPatch(p)
      } catch (e) {
        if (my === seq.current) {
          setPatch(null)
          setError(errMsg(e))
        }
      }
    },
    [projectId, worktreePath]
  )

  const load = useCallback(
    async (m: DiffMode) => {
      setLoading(true)
      setError(null)
      try {
        const s = await window.api.diffSummary(projectId, worktreePath, m)
        setSummary(s)
        const keep = selRef.current && s.files.some((f) => f.path === selRef.current) ? selRef.current : (s.files[0]?.path ?? null)
        setSelected(keep)
        await loadFile(m, keep)
      } catch (e) {
        setSummary(null)
        setPatch(null)
        setError(errMsg(e))
        onError(e)
      } finally {
        setLoading(false)
      }
    },
    [projectId, worktreePath, loadFile, onError]
  )

  useEffect(() => {
    if (!request) return
    selRef.current = request.path
    setSelected(request.path)
    setHideList(true)
    if (request.mode !== mode) setMode(request.mode)
    else if (visible) void load(mode)
  }, [request?.n]) // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh when the tab is shown, when the mode changes, and when the app window regains focus (no timers).
  useEffect(() => {
    if (visible) void load(mode)
  }, [visible, mode]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!visible) return
    return window.api.onFocus(() => void load(mode))
  }, [visible, mode, load])

  const pick = (path: string) => {
    setSelected(path)
    void loadFile(mode, path)
  }

  const files = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return (summary?.files ?? []).filter((f) => !q || f.path.toLowerCase().includes(q))
  }, [summary, filter])

  const totals = useMemo(() => {
    let a = 0
    let d = 0
    for (const f of summary?.files ?? []) {
      a += f.added ?? 0
      d += f.deleted ?? 0
    }
    return { a, d }
  }, [summary])

  const lines = useMemo(() => (patch ? annotateWordDiff(parsePatch(patch.patch)) : []), [patch])
  const shown = showAll ? lines : lines.slice(0, MAX_RENDER_LINES)
  const rows = useMemo(() => (view === 'split' ? toSplit(shown) : []), [view, shown])
  const current = summary?.files.find((f) => f.path === selected)
  const lang = current ? languageFor(current.path) : null

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const i = files.findIndex((f) => f.path === selected)
    const n = files[Math.max(0, Math.min(files.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (n) pick(n.path)
  }

  const style = { ...rect, display: visible ? 'flex' : 'none', fontFamily, fontSize } as CSSProperties

  return (
    <div className="diffview" data-testid="diff-view" data-visible={visible} style={style} onMouseDown={onFocusPane}>
      <div className="diff-bar">
        <button type="button" className={`ibtn ${hideList ? '' : 'on'}`} title={hideList ? 'Show the file list' : 'Hide the file list'} aria-pressed={!hideList} data-testid="diff-list-toggle" onClick={() => setHideList((h) => !h)}>
          <Ico as={PanelLeft} size={14} />
        </button>
        <div className="seg" role="group" aria-label="What to compare">
          <button type="button" className={mode === 'changes' ? 'on' : ''} data-testid="diff-mode-changes" title="Working tree against HEAD: staged, unstaged and untracked files" onClick={() => setMode('changes')}>
            Uncommitted
          </button>
          <button
            type="button"
            className={mode === 'branch' ? 'on' : ''}
            data-testid="diff-mode-branch"
            title="Everything this branch changed since it left the default branch, plus uncommitted work (the PR view)"
            onClick={() => setMode('branch')}
          >
            Branch vs base
          </button>
        </div>
        <span className="diff-sum" data-testid="diff-summary">
          {summary ? (
            <>
              {summary.files.length}{summary.truncated ? '+' : ''} file{summary.files.length === 1 ? '' : 's'} <b className="add">+{totals.a}</b> <b className="del">−{totals.d}</b>
              {summary.baseLabel && <> · base <code>{summary.baseLabel}</code> @ {summary.from}</>}
              {!summary.baseLabel && summary.from !== '(empty)' && <> · vs HEAD {summary.from}</>}
            </>
          ) : loading ? 'Loading…' : ''}
        </span>
        <span className="diff-bar-actions">
          <button type="button" className="ibtn" title={view === 'unified' ? 'Switch to side-by-side' : 'Switch to unified'} data-testid="diff-view-toggle" onClick={() => setView((v) => (v === 'unified' ? 'split' : 'unified'))}>
            <Ico as={view === 'unified' ? Columns2 : Rows2} size={14} />
          </button>
          <button
            type="button"
            className="ibtn"
            title="Copy this file's diff"
            disabled={!patch || !patch.patch}
            data-testid="diff-copy"
            onClick={() => void navigator.clipboard.writeText(patch?.patch ?? '').catch(onError)}
          >
            <Ico as={Copy} size={14} />
          </button>
          <button type="button" className="ibtn" title="Refresh" data-testid="diff-refresh" onClick={() => void load(mode)}>
            <Ico as={RefreshCw} size={14} className={loading ? 'spin' : ''} />
          </button>
        </span>
      </div>

      <div className="diff-body">
        <div className="diff-files" hidden={hideList} tabIndex={0} onKeyDown={onListKey} data-testid="diff-files">
          <input className="diff-filter" placeholder="Filter files…" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          {summary && summary.files.length === 0 && <div className="hint indent" data-testid="diff-empty">{mode === 'changes' ? 'No uncommitted changes.' : 'Nothing differs from the base branch.'}</div>}
          {files.map((f) => (
            <div key={f.path} className={`diff-file ${f.path === selected ? 'sel' : ''}`} data-testid={`diff-file-${f.path}`} data-status={f.status} title={`${STATUS_TITLE[f.status]}${f.oldPath ? ` (from ${f.oldPath})` : ''}\n${f.path}`} onClick={() => pick(f.path)}>
              <StatusBadge status={f.status} />
              <FileTypeIcon name={f.path.split('/').pop() ?? f.path} size={16} />
              <span className="dname">
                <span className="dbase">{f.path.split('/').pop()}</span>
                <span className="ddir">{f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : ''}</span>
              </span>
              <span className="dcount">
                {f.added === null && f.status !== 'U' ? 'bin' : f.added !== null ? (<><b className="add">+{f.added}</b> <b className="del">−{f.deleted}</b></>) : ''}
              </span>
            </div>
          ))}
          {summary?.truncated && <div className="hint indent">Showing the first files only.</div>}
        </div>

        <div className="diff-content" data-testid="diff-content">
          {error && <pre className="err">{error}</pre>}
          {current && (
            <div className="diff-title">
              <StatusBadge status={current.status} /> {current.oldPath ? `${current.oldPath} → ` : ''}{current.path}
              {onReveal && (
                <button type="button" className="mini reveal-btn" data-testid="diff-reveal" title="Show this file in the folder tree" onClick={() => onReveal(current.path)}>
                  <Ico as={FolderTree} size={12} /> Show in tree
                </button>
              )}
            </div>
          )}
          {patch?.binary && <div className="hint indent">Binary file: no text diff.</div>}
          {patch && !patch.binary && lines.length === 0 && <div className="hint indent">{current?.status === 'U' ? 'Empty new file.' : 'No textual changes (mode or whitespace only).'}</div>}
          {view === 'unified' ? (
            <div className="dl-table" data-testid="diff-lines">
              {shown.map((l, i) => <UnifiedLine key={i} l={l} lang={lang} />)}
            </div>
          ) : (
            <div className="ds-table" data-testid="diff-lines">
              {rows.map((r, i) =>
                r.span ? (
                  <div key={i} className={`dl ${r.span.kind}`}><span className="dtext">{r.span.kind === 'hunk' ? `@@ ${r.span.text}` : r.span.text}</span></div>
                ) : (
                  <div key={i} className="ds-row">
                    <SplitCell l={r.left} lang={lang} />
                    <SplitCell l={r.right} lang={lang} />
                  </div>
                )
              )}
            </div>
          )}
          {lines.length > MAX_RENDER_LINES && !showAll && (
            <div className="hint indent">
              Showing the first {MAX_RENDER_LINES} of {lines.length} lines. <button type="button" className="mini" onClick={() => setShowAll(true)}>Show all</button>
            </div>
          )}
          {patch?.truncated && <div className="hint indent err-text">This diff is larger than 1 MB; the rest is cut off.</div>}
        </div>
      </div>
    </div>
  )
}

/** One line's text with syntax colours and, for a modified line, the darker changed-text highlight. */
function Code({ l, lang }: { l: DiffLine; lang: string | null }) {
  const segs = useMemo(() => applyRanges(highlightLine(l.text, lang), l.ranges), [l, lang])
  return (
    <span className="dtext">
      {segs.map((s, i) => (s.cls || s.changed ? <span key={i} className={`${s.cls ?? ''} ${s.changed ? 'wd' : ''}`}>{s.text}</span> : s.text))}
    </span>
  )
}

function UnifiedLine({ l, lang }: { l: DiffLine; lang: string | null }) {
  if (l.kind === 'hunk') return <div className="dl hunk"><span className="dno" /><span className="dno" /><span className="dtext">@@ {l.text}</span></div>
  if (l.kind === 'meta' || l.kind === 'note') return <div className={`dl ${l.kind}`}><span className="dno" /><span className="dno" /><span className="dtext">{l.text}</span></div>
  return (
    <div className={`dl ${l.kind}`}>
      <span className="dno">{l.oldNo ?? ''}</span>
      <span className="dno">{l.newNo ?? ''}</span>
      <span className="dsign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</span>
      <Code l={l} lang={lang} />
    </div>
  )
}

function SplitCell({ l, lang }: { l?: DiffLine; lang: string | null }) {
  if (!l) return <div className="dl empty"><span className="dno" /><span className="dtext" /></div>
  const n = l.kind === 'del' ? l.oldNo : l.kind === 'add' ? l.newNo : l.oldNo
  return (
    <div className={`dl ${l.kind}`}>
      <span className="dno">{n ?? ''}</span>
      <Code l={l} lang={lang} />
    </div>
  )
}
