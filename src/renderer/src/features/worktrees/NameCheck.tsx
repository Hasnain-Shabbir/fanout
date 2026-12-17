import type { NameConflict } from '@shared/worktreeName'
import { useCallback, useEffect, useState } from 'react'
import { errMsg } from '../../app/helpers'
import { confirmPrune } from './prune'

export type NameCheckState =
  | { state: 'empty' | 'checking' | 'free' }
  | { state: 'conflict'; conflict: NameConflict }
  | { state: 'error'; error: string }

export interface NameCheckResult {
  state: NameCheckState['state']
  value: NameCheckState
  projectId: string
  recheck: () => void
}

/** Asks main (read-only) whether `folder` is free, 250 ms after the last keystroke. */
export function useNameCheck(projectId: string, folder: string): NameCheckResult {
  const [value, setValue] = useState<NameCheckState>({ state: 'empty' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!folder) {
      setValue({ state: 'empty' })
      return
    }
    setValue({ state: 'checking' })
    let live = true
    const t = setTimeout(() => {
      window.api.checkWorktreeName(projectId, folder).then(
        (c) => live && setValue(c ? { state: 'conflict', conflict: c } : { state: 'free' }),
        (e) => live && setValue({ state: 'error', error: errMsg(e) })
      )
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [projectId, folder, tick])
  const recheck = useCallback(() => setTick((n) => n + 1), [])
  return { state: value.state, value, projectId, recheck }
}

/** Shows the folder name that will be used, and why it cannot be used (with a way out) when it is taken. */
export function NameCheck({ typed, folder, check, onUse }: { typed: string; folder: string; check: NameCheckResult; onUse: (name: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [pruneError, setPruneError] = useState<string | null>(null)
  const v = check.value

  const cleanUp = async (path: string) => {
    if (!confirmPrune(path)) return
    setBusy(true)
    setPruneError(null)
    try {
      await window.api.pruneWorktrees(check.projectId)
      check.recheck()
    } catch (e) {
      setPruneError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const use = (s: string | null) => s && <button type="button" onClick={() => onUse(s)} data-testid="wt-name-suggest">Use “{s}”</button>

  return (
    <div className="name-check" data-testid="wt-name-check" data-state={v.state}>
      {folder && folder !== typed.trim() && <div className="hint tight" data-testid="wt-folder">Folder: <code>{folder}</code></div>}
      {typed.trim() && !folder && <div className="warn">Use at least one letter or digit.</div>}
      {v.state === 'conflict' && v.conflict.kind === 'worktree' && (
        <div className="warn" data-testid="wt-conflict">
          A worktree folder named “{folder}” already exists{v.conflict.branch ? ` (now on branch ${v.conflict.branch})` : ''}. {use(v.conflict.suggestion)}
        </div>
      )}
      {v.state === 'conflict' && v.conflict.kind === 'folder' && (
        <div className="warn" data-testid="wt-conflict">
          A folder already exists at <code>{v.conflict.path}</code>. {use(v.conflict.suggestion)}
        </div>
      )}
      {v.state === 'conflict' && v.conflict.kind === 'missing' && (
        <div className="warn" data-testid="wt-conflict">
          Git still has a record of a worktree “{folder}” whose folder was deleted.{' '}
          <button type="button" disabled={busy} onClick={() => void cleanUp(v.conflict.path)} data-testid="wt-prune">{busy ? 'Cleaning up…' : 'Clean up'}</button> {use(v.conflict.suggestion)}
        </div>
      )}
      {v.state === 'error' && <div className="warn">{v.error}</div>}
      {pruneError && <pre className="err">{pruneError}</pre>}
    </div>
  )
}
