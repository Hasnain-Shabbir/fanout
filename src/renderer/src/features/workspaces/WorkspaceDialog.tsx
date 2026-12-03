import type { Config, WorkspacePreview, Worktree } from '@shared/types'
import { useEffect, useState } from 'react'
import { errMsg, keyOf } from '../../app/helpers'
import type { Sel } from '../../app/types'

/** Pick two or more worktrees (any project) and write a .code-workspace so one VS Code window shows them all. */
export function WorkspaceDialog({ config, worktrees, preselect, onClose }: { config: Config; worktrees: Record<string, Worktree[]>; preselect: Sel[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Record<string, boolean>>(() => Object.fromEntries(preselect.map((s) => [keyOf(s), true])))
  const [name, setName] = useState('feature')
  const [dir, setDir] = useState<string | undefined>(undefined)
  const [pv, setPv] = useState<WorkspacePreview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const [written, setWritten] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const all = config.projects.flatMap((p) => (worktrees[p.id] ?? []).map((wt) => ({ p, wt })))
  const selection = all.filter(({ p, wt }) => picked[keyOf({ projectId: p.id, path: wt.path })]).map(({ p, wt }) => ({ projectId: p.id, path: wt.path }))
  const input = { selection, name, dir }
  const selKey = JSON.stringify(input)

  useEffect(() => {
    setWritten(null)
    setOverwrite(false)
    if (selection.length < 2) {
      setPv(null)
      setErr(selection.length ? 'Choose at least two worktrees' : null)
      return
    }
    let live = true
    window.api.workspacePreview(input).then(
      (r) => live && (setPv(r), setErr(null)),
      (e) => live && (setPv(null), setErr(errMsg(e)))
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey])

  const write = async (open: boolean) => {
    setBusy(true)
    setErr(null)
    try {
      const r = await window.api.workspaceWrite(input, overwrite)
      setWritten(r.target)
      if (open) await window.api.workspaceOpen(input)
      setPv(await window.api.workspacePreview(input).catch(() => pv))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const canWrite = !!pv && !busy && (!pv.exists || overwrite)

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" data-testid="workspace-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>VS Code workspace</h3>
        <div className="hint tight">One VS Code window with several worktrees (for example frontend and backend for one feature). Pick two or more.</div>
        <div className="ws-list">
          {all.map(({ p, wt }) => {
            const k = keyOf({ projectId: p.id, path: wt.path })
            return (
              <label key={k} className="inline" data-testid="ws-wt" data-wt={`${p.name} / ${wt.branch ?? wt.path}`}>
                <input type="checkbox" checked={!!picked[k]} onChange={(e) => setPicked((m) => ({ ...m, [k]: e.target.checked }))} /> {p.name} / {wt.branch ?? wt.path.split('/').pop()}{wt.isMain && <em> main</em>}
              </label>
            )
          })}
        </div>
        <label>File name
          <input value={name} onChange={(e) => setName(e.target.value)} data-testid="ws-name" />
        </label>
        <div className="row left">
          <button type="button" data-testid="ws-choose" onClick={() => void window.api.workspaceChooseDir().then((d) => d && setDir(d)).catch((e) => setErr(errMsg(e)))}>Choose folder…</button>
          {dir && <button type="button" onClick={() => setDir(undefined)}>Use the app folder</button>}
        </div>
        {pv && (
          <>
            <div className="hint tight">Will write to:</div>
            <code data-testid="ws-target">{pv.target}</code>
            {!pv.isDefaultDir && <div className="hint tight warn">This is a folder you chose. If it is inside a repository, the file will show up there.</div>}
            <pre className="diff" data-testid="ws-content">{pv.content}</pre>
            {pv.exists && (
              <label className="inline warn"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} data-testid="ws-overwrite" /> That file already exists. Replace it.</label>
            )}
          </>
        )}
        {written && <div className="hint tight" data-testid="ws-written">Written: {written}</div>}
        {err && <pre className="err">{err}</pre>}
        <div className="row">
          <button type="button" onClick={onClose}>Close</button>
          {written && <button type="button" data-testid="ws-open" onClick={() => void window.api.workspaceOpen(input).catch((e) => setErr(errMsg(e)))}>Open in VS Code</button>}
          <button type="button" disabled={!canWrite} data-testid="ws-write" onClick={() => void write(false)}>Write file</button>
          <button type="button" className="primary" disabled={!canWrite} data-testid="ws-write-open" onClick={() => void write(true)}>Write &amp; open in VS Code</button>
        </div>
      </div>
    </div>
  )
}
