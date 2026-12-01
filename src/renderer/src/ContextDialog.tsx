import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { ContextReport } from '@shared/contextReport'
import { Ico } from './components'
import { buildGrid, isDeferred, type Cell } from './lib/contextGrid'
import { fmtTokPrecise as fmtTok } from './lib/format'
import { timeAgo } from './lib/time'

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** One colour per category, taken from the theme's code colours so every app theme restyles it. */
const COLOR: Record<string, string> = {
  'System prompt': 'var(--tk-meta)',
  'System tools': 'var(--tk-kw)',
  'MCP tools': 'var(--tk-fn)',
  'MCP server instructions': 'var(--tk-str)',
  'Memory files': 'var(--tk-type)',
  Skills: 'var(--tk-num)',
  Messages: 'var(--accent)',
  'Free space': 'var(--line-2)',
  'Autocompact buffer': 'var(--faint)'
}
const colorOf = (name: string) => COLOR[name.replace(/ \(deferred\)$/, '')] ?? 'var(--dim)'

/** One cell of Claude's grid: a dot for used context (half-filled when the share is under a cell), an outline for free space, a crossed square for the autocompact buffer. */
function Glyph({ cell, color }: { cell: Cell; color?: string }) {
  if (cell.kind === 'free') return <svg viewBox="0 0 14 14" className="ctx-cell free"><rect x="2.2" y="2.2" width="9.6" height="9.6" rx="2.6" fill="none" stroke="var(--line-2)" strokeWidth="1.3" /></svg>
  if (cell.kind === 'buffer')
    return (
      <svg viewBox="0 0 14 14" className="ctx-cell buffer">
        <rect x="2.2" y="2.2" width="9.6" height="9.6" rx="2.6" fill="none" stroke="var(--faint)" strokeWidth="1.3" />
        <path d="M5 5l4 4M9 5l-4 4" stroke="var(--faint)" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    )
  return (
    <svg viewBox="0 0 14 14" className="ctx-cell used" data-cat={cell.category}>
      {cell.partial ? (
        <>
          <circle cx="7" cy="7" r="5.2" fill="none" stroke={color} strokeWidth="1.4" />
          <path d="M7 1.8A5.2 5.2 0 0 0 7 12.2Z" fill={color} />
        </>
      ) : (
        <circle cx="7" cy="7" r="5.2" fill={color} />
      )}
    </svg>
  )
}

const isFree = (n: string) => /^free space$/i.test(n)
const isBuffer = (n: string) => /^autocompact buffer$/i.test(n)
const readView = (): 'list' | 'grid' => {
  try {
    return localStorage.getItem('wt.ctxView') === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

/** What is actually loaded, largest first, each with its own bar: readable even when the window is huge and little is used. */
function UsedList({ r }: { r: ContextReport }) {
  const used = r.categories.filter((c) => !isDeferred(c.name) && !isFree(c.name) && !isBuffer(c.name) && c.tokens > 0).sort((a, b) => b.tokens - a.tokens)
  const sum = used.reduce((s, c) => s + c.tokens, 0) || 1
  const rest = r.categories.filter((c) => isFree(c.name) || isBuffer(c.name))
  const deferred = r.categories.filter((c) => isDeferred(c.name))
  return (
    <div className="ctx-list" data-testid="context-categories">
      <div className="ctx-stack" role="img" aria-label="What is loaded, by category">
        {used.map((c) => <span key={c.name} style={{ width: `${(c.tokens / sum) * 100}%`, background: colorOf(c.name) }} title={`${c.name}: ${fmtTok(c.tokens)}`} />)}
      </div>
      <div className="ctx-list-head dim"><span>Loaded now</span><span>tokens</span><span title="Share of what is loaded">of loaded</span></div>
      {used.map((c) => (
        <div className="ctx-item" key={c.name} data-cat={c.name} title={`${c.name}: ${fmtTok(c.tokens)} tokens, ${c.pct.toFixed(1)}% of the window`}>
          <span className="ctx-dot" style={{ background: colorOf(c.name) }} />
          <span className="ctx-iname">{c.name}</span>
          <span className="ctx-track"><span style={{ width: `${(c.tokens / sum) * 100}%`, background: colorOf(c.name) }} /></span>
          <span className="ctx-tok">{fmtTok(c.tokens)}</span>
          <span className="ctx-pct">{Math.round((c.tokens / sum) * 100)}%</span>
        </div>
      ))}
      <div className="ctx-foot">
        {rest.map((c) => (
          <div className="ctx-item muted" key={c.name} data-cat={c.name}>
            <span className="ctx-iname">{c.name}</span>
            <span className="ctx-tok">{fmtTok(c.tokens)}</span>
            <span className="ctx-pct">{c.pct.toFixed(1)}%</span>
          </div>
        ))}
        {deferred.length > 0 && <div className="ctx-defer-title dim">Available on demand (not loaded)</div>}
        {deferred.map((c) => (
          <div className="ctx-item muted" key={c.name} data-cat={c.name}>
            <span className="ctx-iname">{c.name.replace(' (deferred)', '')}</span>
            <span className="ctx-tok">{fmtTok(c.tokens)}</span>
            <span className="ctx-pct" />
          </div>
        ))}
      </div>
    </div>
  )
}

// Last report per session: shown at once on reopen while a fresh one is requested.
const cache = new Map<string, { report: ContextReport; at: number }>()

/**
 * The /context breakdown of one Claude session: the app asks the user's own `claude` for it (read-only, nothing is saved) when
 * this dialog opens or on Refresh, never on a timer.
 */
export function ContextDialog({ projectId, worktreePath, sessionId, onClose }: { projectId: string; worktreePath: string; sessionId: string; onClose: () => void }) {
  const [entry, setEntry] = useState(cache.get(sessionId) ?? null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view, setViewState] = useState<'list' | 'grid'>(readView)
  const setView = (v: 'list' | 'grid') => {
    setViewState(v)
    try { localStorage.setItem('wt.ctxView', v) } catch { /* not persisted */ }
  }
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    setLoading(true)
    setError(null)
    try {
      const report = await window.api.claudeContext(projectId, worktreePath, sessionId)
      const e = { report, at: Date.now() }
      cache.set(sessionId, e)
      if (my === seq.current) setEntry(e)
    } catch (e) {
      if (my === seq.current) setError(errMsg(e))
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [projectId, worktreePath, sessionId])

  useEffect(() => {
    void load()
  }, [load])

  const r = entry?.report
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal ctx-modal" data-testid="context-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="ctx-head">
          <h3>Context Usage</h3>
          <span className="grow" />
          <div className="seg" role="group" aria-label="View">
            <button type="button" className={view === 'list' ? 'on' : ''} data-testid="context-view-list" onClick={() => setView('list')}>List</button>
            <button type="button" className={view === 'grid' ? 'on' : ''} data-testid="context-view-grid" onClick={() => setView('grid')}>Grid</button>
          </div>
          {entry && <span className="dim ctx-age">{loading ? 'refreshing…' : `as of ${timeAgo(entry.at)}`}</span>}
          <button type="button" className="ibtn" title="Ask Claude again" disabled={loading} data-testid="context-refresh" onClick={() => void load()}>
            <Ico as={RefreshCw} size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
        {!r && !error && <p className="dim" data-testid="context-loading">Asking Claude for the breakdown (a few seconds)…</p>}
        {error && <pre className="err" data-testid="context-error">{error}</pre>}
        {r && (
          <>
            <div className="ctx-total" data-testid="context-total">
              <b>{fmtTok(r.used)}</b> of {fmtTok(r.window)} tokens · {r.pct}% <span className="dim">· {r.model}</span>
            </div>
            {view === 'list' ? <UsedList r={r} /> : (
            <div className="ctx-visual">
              <div className="ctx-grid" data-testid="context-grid" role="img" aria-label="Context usage by category">
                {buildGrid(r.categories, r.window).map((cell, i) => (
                  <Glyph key={i} cell={cell} color={cell.kind === 'used' ? colorOf(cell.category) : undefined} />
                ))}
              </div>
              <div className="ctx-legend" data-testid="context-categories">
                {r.categories.filter((c) => !isDeferred(c.name)).map((c) => (
                  <div className="ctx-line" key={c.name} data-cat={c.name}>
                    <Glyph cell={/^free space$/i.test(c.name) ? { kind: 'free' } : /^autocompact buffer$/i.test(c.name) ? { kind: 'buffer' } : { kind: 'used', category: c.name, partial: false }} color={colorOf(c.name)} />
                    <span className="ctx-name">{c.name}: <b>{fmtTok(c.tokens)}</b> tokens <span className="dim">({c.pct.toFixed(1)}%)</span></span>
                  </div>
                ))}
                {r.categories.some((c) => isDeferred(c.name)) && <div className="ctx-defer-title dim">Available on demand (not loaded)</div>}
                {r.categories.filter((c) => isDeferred(c.name)).map((c) => (
                  <div className="ctx-line deferred" key={c.name} data-cat={c.name}>
                    <Glyph cell={{ kind: 'used', category: c.name, partial: true }} color={colorOf(c.name)} />
                    <span className="ctx-name">{c.name.replace(' (deferred)', '')}: <b>{fmtTok(c.tokens)}</b> tokens</span>
                  </div>
                ))}
              </div>
            </div>
            )}
            {r.sections.map((s) => (
              <details key={s.title} className="ctx-sec" data-testid="context-section">
                <summary>{s.title} <span className="dim">({s.rows.length})</span></summary>
                <div className="ctx-rows">
                  {[...s.rows].sort((a, b) => b.tokens - a.tokens).map((row, i) => (
                    <div className="ctx-row" key={`${row.name}-${i}`} title={row.detail ? `${row.name}\n${row.detail}` : row.name}>
                      <span className="ctx-rname">{row.name}</span>
                      <span className="ctx-rdetail">{row.detail}</span>
                      <span className="ctx-tok">{fmtTok(row.tokens)}</span>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </>
        )}
        <div className="hint tight">Same numbers as <code>/context</code> inside Claude. Read-only: nothing is saved and no message is sent.</div>
        <div className="row"><button type="button" onClick={onClose}>Close</button></div>
      </div>
    </div>
  )
}
