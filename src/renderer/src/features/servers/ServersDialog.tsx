import { useCallback, useEffect, useState } from 'react'
import { Globe, RefreshCw, Square } from 'lucide-react'
import type { Config, ServerInfo, Worktree } from '@shared/types'
import { Ico } from '../../components/ui/primitives'

interface Row {
  projectId: string
  projectName: string
  path: string
  label: string
  server: ServerInfo
}

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/**
 * Every dev server running in any worktree of any project, with Open and Stop. Passive: one scan when the dialog opens
 * and when you press refresh (no timer). Open/Stop go through the same main-side checks as the status bar
 * (`servers:open|stop` re-scan and only act on a port/pid currently attributed to that worktree).
 */
export function ServersDialog({ config, worktrees, onClose, onChanged }: { config: Config; worktrees: Record<string, Worktree[]>; onClose: () => void; onChanged: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const per = await Promise.all(
        config.projects.map(async (p) => {
          try {
            const by = await window.api.serversList(p.id, true)
            return Object.entries(by).flatMap(([path, list]) =>
              list.map((server): Row => {
                const wt = worktrees[p.id]?.find((w) => w.path === path)
                return { projectId: p.id, projectName: p.name, path, label: p.worktreeNames?.[path] ?? wt?.branch ?? (path.split('/').pop() || path), server }
              })
            )
          } catch {
            return [] as Row[]
          }
        })
      )
      setRows(per.flat().sort((a, b) => a.projectName.localeCompare(b.projectName) || a.label.localeCompare(b.label) || a.server.port - b.server.port))
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }, [config.projects, worktrees])

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stop = async (rs: Row[]) => {
    setBusy(true)
    setError(null)
    const failed: string[] = []
    for (const r of rs) {
      try {
        await window.api.serverStop(r.projectId, r.path, r.server.pid)
      } catch (e) {
        failed.push(`:${r.server.port} ${errMsg(e)}`)
      }
    }
    if (failed.length) setError(failed.join('\n'))
    await new Promise((res) => setTimeout(res, 600)) // let the process actually exit before re-scanning
    await load()
    onChanged()
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal servers-modal" data-testid="servers-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <h3>Running servers</h3>
        <p className="dim">Dev servers listening from any worktree. Stop sends a normal terminate signal (SIGTERM).</p>
        {rows === null ? (
          <p className="dim">Scanning…</p>
        ) : rows.length === 0 ? (
          <p className="dim" data-testid="servers-empty">No dev servers are running in your worktrees.</p>
        ) : (
          <div className="srv-list">
            {rows.map((r) => (
              <div className="srv-row" key={`${r.projectId}:${r.path}:${r.server.pid}:${r.server.port}`} data-testid="server-row">
                <div className="srv-main">
                  <span className="srv-where">{r.projectName} / {r.label}</span>
                  <span className="srv-what">{r.server.command} · pid {r.server.pid}</span>
                </div>
                <span className="srv-port">:{r.server.port}</span>
                <button type="button" disabled={busy} title={`Open http://localhost:${r.server.port}`} onClick={() => void window.api.serverOpen(r.projectId, r.path, r.server.port).catch((e) => setError(errMsg(e)))}>
                  <Ico as={Globe} size={13} /> Open
                </button>
                <button type="button" className="danger" disabled={busy} data-testid={`servers-stop-${r.server.port}`} onClick={() => void stop([r])}>
                  <Ico as={Square} size={12} /> Stop
                </button>
              </div>
            ))}
          </div>
        )}
        {error && <pre className="err">{error}</pre>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => void load()}>
            <Ico as={RefreshCw} size={13} className={busy ? 'spin' : ''} /> Refresh
          </button>
          <span className="grow" />
          {rows && rows.length > 1 && (
            <button type="button" className="danger" disabled={busy} data-testid="servers-stop-all" onClick={() => { if (window.confirm(`Stop all ${rows.length} servers?`)) void stop(rows) }}>
              Stop all
            </button>
          )}
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
