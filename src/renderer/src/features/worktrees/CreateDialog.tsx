import { copiesLocalFiles, DEFAULT_COPY_PATHS } from '@shared/copyPaths'
import type { AddWorktreeResult, BranchInfo, Project } from '@shared/types'
import { toFolderName } from '@shared/worktreeName'
import { useEffect, useState } from 'react'
import { errMsg } from '../../app/helpers'
import { BranchSelect } from './BranchSelect'
import { NameCheck, useNameCheck } from './NameCheck'

/** Default new-branch name from what was typed: spaces become "-", slashes are kept (git checks the rest). */
const toBranchDefault = (s: string) => s.trim().replace(/\s+/g, '-')

export function CreateDialog({ project, onClose, onCreated }: { project: Project; onClose: () => void; onCreated: (res: AddWorktreeResult, runPostCreate: boolean) => void }) {
  const [info, setInfo] = useState<BranchInfo | null>(null)
  const [name, setName] = useState('')
  const [branch, setBranch] = useState('')
  const [branchTouched, setBranchTouched] = useState(false)
  const [base, setBase] = useState('')
  const [existing, setExisting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [runPost, setRunPost] = useState(true)
  const [copyEnv, setCopyEnv] = useState(copiesLocalFiles(project))
  const folder = toFolderName(name)
  const check = useNameCheck(project.id, folder)

  useEffect(() => {
    void window.api.listBranches(project.id).then((i) => {
      setInfo(i)
      setBase(i.defaultBranch)
    }).catch((e) => setError(errMsg(e)))
  }, [project.id])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await window.api.addWorktree(project.id, { name: folder, branch: branch || toBranchDefault(name), base, useExistingBranch: existing, copyEnv })
      onCreated(res, runPost)
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <h3>New worktree in {project.name}</h3>
        <label>
          <input type="checkbox" checked={existing} onChange={(e) => { setExisting(e.target.checked); setBranch(e.target.checked ? '' : toBranchDefault(name)); setBranchTouched(false) }} /> Use an existing branch
        </label>
        <label>Name (folder)
          <input autoFocus value={name} onChange={(e) => { setName(e.target.value); if (!branchTouched && !existing) setBranch(toBranchDefault(e.target.value)) }} placeholder="auth" data-testid="wt-name" />
        </label>
        <NameCheck typed={name} folder={folder} check={check} onUse={setName} />
        {existing ? (
          <div className="field">Existing branch
            <BranchSelect value={branch} onChange={setBranch} branches={info?.branches ?? []} current={info?.current} defaultBranch={info?.defaultBranch} testid="branch-existing" />
          </div>
        ) : (
          <>
            <label>New branch name
              <input value={branch} onChange={(e) => { setBranch(e.target.value); setBranchTouched(true) }} placeholder="same as name" />
            </label>
            <div className="field">Base branch
              <BranchSelect value={base} onChange={setBase} branches={info?.branches ?? []} current={info?.current} defaultBranch={info?.defaultBranch} testid="branch-base" />
            </div>
          </>
        )}
        <div className="postcreate" data-testid="copy-preview">
          <label>
            <input type="checkbox" checked={copyEnv} onChange={(e) => setCopyEnv(e.target.checked)} data-testid="copy-run" /> Copy files from the main checkout (plain copy, never overwrites):
          </label>
          <code>{(project.copyPaths ?? [...DEFAULT_COPY_PATHS]).join('  ') || '(nothing listed: set it in project settings)'}</code>
        </div>
        {project.postCreateCommand ? (
          <div className="postcreate" data-testid="postcreate-preview">
            <label>
              <input type="checkbox" checked={runPost} onChange={(e) => setRunPost(e.target.checked)} data-testid="postcreate-run" /> Run post-create command in a new shell tab after creating:
            </label>
            <code>{project.postCreateCommand}</code>
          </div>
        ) : (
          <div className="hint tight">No post-create command for this project (set one with ⚙ on the project).</div>
        )}
        {error && <pre className="err">{error}</pre>}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={busy || !folder || check.state !== 'free' || (existing ? !branch : !base)}>{busy ? 'Creating…' : 'Create & open'}</button>
        </div>
      </form>
    </div>
  )
}
