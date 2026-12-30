import { copiesLocalFiles, DEFAULT_COPY_PATHS, validateCopyPatterns } from '@shared/copyPaths'
import { MODEL_ALIASES, validateModel } from '@shared/models'
import { validatePostCreateCommand } from '@shared/settingsValidation'
import type { ClaudeAccount, Project } from '@shared/types'
import { useEffect, useState } from 'react'
import { errMsg } from '../../app/helpers'
import { ChatAllowList } from './ChatAllowList'

export function ProjectSetupDialog({ project, spaceName, accounts, defaultAccountName, onClose, onSave }: { project: Project; spaceName?: string; accounts: ClaudeAccount[]; defaultAccountName: string; onClose: () => void; onSave: (cmd: string | null, copyEnv: boolean, copyPaths: string[], model: string | null, account: string | null) => void }) {
  const [account, setAccount] = useState(accounts.some((a) => a.name === project.account) ? project.account! : '')
  const [cmd, setCmd] = useState(project.postCreateCommand ?? '')
  const [model, setModel] = useState(project.model ?? '')
  const mv = validateModel(model)
  const [copyEnv, setCopyEnv] = useState(copiesLocalFiles(project))
  const [paths, setPaths] = useState((project.copyPaths ?? [...DEFAULT_COPY_PATHS]).join('\n'))
  const [found, setFound] = useState<{ name: string; dir: boolean }[] | null>(null)
  const [foundErr, setFoundErr] = useState<string | null>(null)
  const v = validatePostCreateCommand(cmd)
  const list = paths.split('\n')
  const pv = validateCopyPatterns(list)
  useEffect(() => {
    let live = true
    window.api.copyCandidates(project.id).then((c) => live && setFound(c), (e) => live && setFoundErr(errMsg(e)))
    return () => { live = false }
  }, [project.id])
  const has = (n: string) => list.some((l) => l.trim().replace(/\/+$/, '') === n)
  const add = (n: string) => setPaths((p) => (has(n) ? p : `${p.trim() ? p.replace(/\n*$/, '\n') : ''}${n}`))
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" data-testid="project-setup" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()} onSubmit={(e) => { e.preventDefault(); if (v.ok && pv.ok && mv.ok) onSave(v.value ?? null, copyEnv, pv.value, mv.value ?? null, account || null) }}>
        <h3>{project.name}: project settings</h3>
        <label>Claude account
          <select value={account} onChange={(e) => setAccount(e.target.value)} data-testid="project-account" disabled={!!spaceName}>
            <option value="">{defaultAccountName} (~/.claude)</option>
            {accounts.map((a) => <option key={a.name} value={a.name}>{a.name} ({a.configDir})</option>)}
          </select>
        </label>
        <div className="hint tight">{spaceName ? `The space “${spaceName}” decides the account.` : accounts.length ? 'New terminals of this project sign in with this account, with its own connectors and history. Running terminals keep theirs.' : 'Add a second account under Settings > Claude to choose here.'}</div>
        <label>Default model for new Claude sessions
          <input list="model-aliases" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Claude's own default" spellCheck={false} data-testid="project-model" />
          <datalist id="model-aliases">{MODEL_ALIASES.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        {mv.ok ? <div className="hint tight">Adds <code>--model {mv.value ?? '…'}</code> when a session starts. Empty = Claude's own default. A one-off choice from the worktree menu wins; <code>/model</code> changes a running session. New sessions only.</div> : <pre className="err" data-testid="project-model-error">{mv.error}</pre>}
        <label>Post-create command
          <input autoFocus value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="pnpm install" data-testid="postcreate-input" />
        </label>
        <div className="hint tight">After "Create worktree" the command is typed into a new shell tab inside the new worktree, so you can see its output. It is shown in the create dialog first, and only runs for worktrees created in this app, never for existing ones. One line; chain steps with &amp;&amp;.</div>
        {!v.ok && <pre className="err">{v.error}</pre>}
        <label>
          <input type="checkbox" checked={copyEnv} onChange={(e) => setCopyEnv(e.target.checked)} /> Copy files from the main checkout into new worktrees by default
        </label>
        <label>Files and folders to copy (one per line)
          <textarea rows={4} spellCheck={false} value={paths} onChange={(e) => setPaths(e.target.value)} data-testid="copypaths-input" placeholder={'.env*\n.claude\n.agents'} />
        </label>
        {!pv.ok && <pre className="err" data-testid="copypaths-error">{pv.error}</pre>}
        <div className="hint tight">
          New worktrees only get what git tracks, so local config such as <code>.claude</code>, <code>.agents</code> or <code>.env*</code> is missing. Listed paths are copied from the main checkout when you create a worktree: plain copy, never overwrites (files git already checked out stay as they are), symlinks are skipped, up to 2000 files / 50 MB. <code>*</code> is allowed in the last part only (<code>.env*</code>).
        </div>
        <div className="chips" data-testid="copy-candidates">
          {foundErr && <span className="hint">Could not scan the main checkout: {foundErr}</span>}
          {found && found.length === 0 && <span className="hint">Nothing untracked or ignored found at the top level of the main checkout.</span>}
          {found && found.length > 0 && <span className="hint">Found in the main checkout (click to add):</span>}
          {found?.map((c) => (
            <button type="button" key={c.name} className={`chip ${has(c.name) ? 'on' : ''}`} disabled={has(c.name)} onClick={() => add(c.name)} data-testid={`cand-${c.name}`}>
              {c.name}{c.dir ? '/' : ''}
            </button>
          ))}
        </div>
        <ChatAllowList projectId={project.id} />
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!v.ok || !pv.ok || !mv.ok}>Save</button>
        </div>
      </form>
    </div>
  )
}
