import type { HooksApplyResult, HooksMode, HooksPreview, Project } from '@shared/types'
import { useCallback, useEffect, useState } from 'react'
import { errMsg } from '../../app/helpers'

function DiffView({ text }: { text: string }) {
  return (
    <pre className="diff" data-testid="hooks-diff">
      {text.split('\n').map((l, i) => (
        <div key={i} className={l.startsWith('+ ') ? 'add' : l.startsWith('- ') ? 'del' : 'ctx'}>{l || ' '}</div>
      ))}
    </pre>
  )
}

/**
 * Opt-in status hooks. Shows, per worktree, exactly what would change in `<worktree>/.claude/settings.local.json`
 * (a real diff), and only writes after an explicit confirm. Never touches ~/.claude.
 */
export function HooksDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const [mode, setMode] = useState<HooksMode>('install')
  const [pv, setPv] = useState<HooksPreview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [pick, setPick] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<HooksApplyResult | null>(null)

  const load = useCallback(
    async (m: HooksMode) => {
      setPv(null)
      setErr(null)
      try {
        const r = await window.api.hooksPreview(project.id, m)
        setPv(r)
        setPick(Object.fromEntries(r.items.map((i) => [i.path, i.changed && !i.error])))
      } catch (e) {
        setErr(errMsg(e))
      }
    },
    [project.id]
  )
  useEffect(() => void load(mode), [mode, load])

  const chosen = pv?.items.filter((i) => pick[i.path] && i.changed && !i.error) ?? []
  const apply = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await window.api.hooksApply(project.id, mode, chosen.map((i) => ({ path: i.path, digest: i.digest })))
      setResult(r)
      await load(mode)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" data-testid="hooks-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>{project.name}: status hooks (opt-in)</h3>
        <div className="hint tight">
          Claude Code can tell Fanout when a turn starts or ends and when it is waiting for permission, instead of the app guessing from terminal output. Output heuristics stay the default and the fallback for any terminal without hooks.
          Each hook runs a small script in this app's data folder that appends one line (event name, terminal id, session id, folder, time) to an events file there. No prompt or transcript text, no network. Claude only runs project hooks after you accept its folder trust prompt, and hooks apply to Claude sessions started after they are installed.
        </div>
        <div className="row left">
          <label className="inline"><input type="radio" name="hooks-mode" checked={mode === 'install'} onChange={() => { setMode('install'); setResult(null) }} data-testid="hooks-mode-install" /> Install</label>
          <label className="inline"><input type="radio" name="hooks-mode" checked={mode === 'remove'} onChange={() => { setMode('remove'); setResult(null) }} data-testid="hooks-mode-remove" /> Remove</label>
        </div>
        {!pv && !err && <div className="hint tight">Reading settings files…</div>}
        {pv && (
          <>
            <details>
              <summary>The script and events file ({pv.events.join(', ')})</summary>
              <div className="hint tight">Script (written to <code>{pv.scriptPath}</code> on install):</div>
              <pre className="diff" data-testid="hooks-script">{pv.scriptText}</pre>
              <div className="hint tight">Events file: <code>{pv.eventsPath}</code></div>
            </details>
            {pv.items.map((i) => (
              <div key={i.path} className="hook-item" data-testid="hooks-item" data-wt={i.label} data-changed={i.changed} data-state={i.state}>
                <label className="inline">
                  <input type="checkbox" disabled={!i.changed || !!i.error} checked={!!pick[i.path] && i.changed && !i.error} onChange={(e) => setPick((m) => ({ ...m, [i.path]: e.target.checked }))} />
                  <b>{i.label}</b>{i.isMain && <em> main checkout</em>} <span className="path">{i.state === 'installed' ? 'hooks installed' : i.state === 'partial' ? 'hooks partly installed' : i.state === 'invalid' ? 'invalid settings file' : 'no hooks'}</span>
                </label>
                <div className="path">{i.settingsFile}</div>
                {i.error ? <pre className="err">{i.error}</pre> : <div className="hint tight">{i.summary}</div>}
                {i.changed && <DiffView text={i.diff} />}
                {mode === 'install' && i.changed && i.gitIgnored === false && <div className="hint tight warn">This new file is not ignored by git: it will show up as untracked in this worktree. Add <code>.claude/settings.local.json</code> to .gitignore or .git/info/exclude if you do not want that.</div>}
              </div>
            ))}
          </>
        )}
        {result && (
          <div className="hint tight" data-testid="hooks-result">
            {result.written.length > 0 && <div>Wrote {result.written.length} file(s). {mode === 'install' ? 'Restart Claude sessions in those worktrees for hooks to take effect.' : 'Running sessions keep their hooks until restarted.'}</div>}
            {result.unchanged.length > 0 && <div>{result.unchanged.length} already up to date.</div>}
            {result.errors.map((e) => <pre key={e.path} className="err">{e.path}: {e.error}</pre>)}
          </div>
        )}
        {err && <pre className="err">{err}</pre>}
        <div className="row">
          <button type="button" onClick={onClose}>Close</button>
          <button type="button" className="primary" disabled={busy || chosen.length === 0} data-testid="hooks-confirm" onClick={() => void apply()}>
            {busy ? 'Writing…' : mode === 'install' ? `Confirm: write hooks to ${chosen.length} file(s)` : `Confirm: remove hooks from ${chosen.length} file(s)`}
          </button>
        </div>
      </div>
    </div>
  )
}
