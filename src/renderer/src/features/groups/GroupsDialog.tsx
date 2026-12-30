import { copiesLocalFiles } from '@shared/copyPaths'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Code, FileText, FolderOpen, Layers, Plus, RefreshCw, Shuffle, Trash2, X } from 'lucide-react'
import type { BranchInfo, Config, Group, GroupMember, ScopeImportResult, ScopeStatusInfo, Worktree } from '@shared/types'
import { BranchSelect } from '../worktrees/BranchSelect'
import { Ico } from '../../components/ui/primitives'
import { generateGroupName } from '@shared/groupNames'
import { timeAgo } from '../../lib/time'
import { folderFor, worktreeLabel } from '../../lib/names'

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const MAX_MEMBERS = 4

interface WtOption {
  key: string
  projectId: string
  path: string
  label: string
}

interface Props {
  config: Config
  worktrees: Record<string, Worktree[]>
  onClose: () => void
  onChanged: () => Promise<void>
  /** Worktrees were created from this dialog: refresh those projects' worktree lists. */
  onWorktreesCreated: (projectIds: string[]) => void
  onError: (e: unknown) => void
  onOpenGroup: (g: Group) => void
}

/** Create and manage groups: members, the scope folder the copy comes from, the import and what changed since. */
export function GroupsDialog({ config, worktrees, onClose, onChanged, onWorktreesCreated, onError, onOpenGroup }: Props) {
  const [selected, setSelected] = useState<string | 'new' | null>(config.groups[0]?.id ?? 'new')
  const group = config.groups.find((g) => g.id === selected)

  const options: WtOption[] = useMemo(
    () =>
      config.projects.flatMap((p) =>
        (worktrees[p.id] ?? []).map((wt) => ({ key: `${p.id}|${wt.path}`, projectId: p.id, path: wt.path, label: `${p.name} / ${worktreeLabel(p, wt)}` }))
      ),
    [config.projects, worktrees]
  )

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal groups" data-testid="groups-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="groups-head">
          <h3><Ico as={Layers} size={16} /> Groups</h3>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <div className="groups-body">
          <div className="groups-list">
            {config.groups.map((g) => (
              <div key={g.id} className={`grp-item ${selected === g.id ? 'sel' : ''}`} data-testid={`group-row-${g.name}`} onClick={() => setSelected(g.id)}>
                <span className="gname">{g.name}</span>
                <span className="gmeta">{g.members.map((m) => m.role).join(' + ')}</span>
              </div>
            ))}
            <button type="button" className="group-add" data-testid="group-new" onClick={() => setSelected('new')}>
              <Ico as={Plus} size={13} /> New group
            </button>
          </div>
          <div className="groups-main">
            {selected === 'new' || !group ? (
              <GroupForm
                key="new"
                config={config}
                options={options}
                onWorktreesCreated={onWorktreesCreated}
                onSubmit={async (name, members) => {
                  const g = await window.api.groupCreate({ name, members })
                  await onChanged()
                  setSelected(g.id)
                }}
                onError={onError}
              />
            ) : (
              <GroupDetail key={group.id} group={group} config={config} onWorktreesCreated={onWorktreesCreated} options={options} onOpenGroup={onOpenGroup} onChanged={onChanged} onGone={() => setSelected(config.groups.find((g) => g.id !== group.id)?.id ?? 'new')} onError={onError} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** A member row that will get a brand-new worktree (and branch) when the group is saved. */
interface FreshWorktree {
  projectId: string
  branch: string
  base: string
}
interface MemberRow {
  role: string
  key: string // `${projectId}|${path}` of an existing worktree, or '' while fresh/unchosen
  fresh?: FreshWorktree
}
const NEW_VALUE = '__new__'
function GroupForm({ initial, config, options, onSubmit, onWorktreesCreated, onError, onCancel }: { initial?: Group; config: Config; options: WtOption[]; onSubmit: (name: string, members: GroupMember[]) => Promise<void>; onWorktreesCreated: (projectIds: string[]) => void; onError: (e: unknown) => void; onCancel?: () => void }) {
  const takenNames = config.groups.map((g) => g.name)
  const [name, setName] = useState(initial?.name ?? generateGroupName(takenNames))
  const [rows, setRows] = useState<MemberRow[]>(
    initial ? initial.members.map((m) => ({ role: m.role, key: `${m.projectId}|${m.worktreePath}` })) : [{ role: 'Frontend', key: '' }, { role: 'Backend', key: '' }]
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [branches, setBranches] = useState<Record<string, BranchInfo>>({})
  const ready = name.trim() !== '' && rows.length > 0 && rows.every((r) => r.role.trim() && (r.fresh ? !!r.fresh.projectId && !!folderFor(r.fresh.branch) && !!r.fresh.base : !!r.key))
  const set = (i: number, patch: Partial<MemberRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  // Branch lists are read once per project, when a row first needs them (read-only).
  const loadBranches = (projectId: string) => {
    if (!projectId || branches[projectId]) return
    window.api.listBranches(projectId).then(
      (info) => {
        setBranches((b) => ({ ...b, [projectId]: info }))
        setRows((rs) => rs.map((r) => (r.fresh && r.fresh.projectId === projectId && !r.fresh.base ? { ...r, fresh: { ...r.fresh, base: info.defaultBranch } } : r)))
      },
      (e) => setError(errMsg(e))
    )
  }
  const startFresh = (i: number) => {
    const projectId = config.projects[0]?.id ?? ''
    set(i, { key: '', fresh: { projectId, branch: '', base: branches[projectId]?.defaultBranch ?? '' } })
    loadBranches(projectId)
  }
  const setFresh = (i: number, patch: Partial<FreshWorktree>) => setRows((rs) => rs.map((r, j) => (j === i && r.fresh ? { ...r, fresh: { ...r.fresh, ...patch } } : r)))

  const submit = async () => {
    setBusy(true)
    setError(null)
    const created: string[] = []
    let current = rows
    try {
      // Create the new worktrees first, one at a time. A created row becomes an ordinary chosen worktree at once, so if a later
      // step fails and the user retries, nothing is created twice.
      for (let i = 0; i < current.length; i++) {
        const r = current[i]
        if (!r.fresh) continue
        const f = r.fresh
        const res = await window.api.addWorktree(f.projectId, { name: folderFor(f.branch), branch: f.branch.trim(), base: f.base, useExistingBranch: false, copyEnv: copiesLocalFiles(config.projects.find((p) => p.id === f.projectId) ?? {}) })
        created.push(f.projectId)
        current = current.map((x, j) => (j === i ? { role: x.role, key: `${f.projectId}|${res.path}` } : x))
        setRows(current)
      }
      if (created.length) onWorktreesCreated([...new Set(created)])
      const members = current.map((r) => {
        const o = options.find((x) => x.key === r.key)
        const [projectId, ...rest] = r.key.split('|')
        return { projectId: o?.projectId ?? projectId, worktreePath: o?.path ?? rest.join('|'), role: r.role.trim() }
      })
      await onSubmit(name.trim(), members)
    } catch (e) {
      if (created.length) onWorktreesCreated([...new Set(created)])
      setError(`${errMsg(e)}${created.length ? `\n\n${created.length} worktree(s) were already created and are kept; fix the problem and press the button again.` : ''}`)
      onError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="group-form" data-testid="group-form" onSubmit={(e) => { e.preventDefault(); if (ready) void submit() }}>
      <h4>{initial ? 'Edit group' : 'New group'}</h4>
      <div className="hint tight">A group is one feature worked on in several repos at once. It gets its own folder for the shared notes (outside your repos, never committed). Pick existing worktrees or create new ones (with new branches) right here.</div>
      <label>Name
        <span className="name-row">
          <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="F01 Auth" data-testid="group-name-input" />
          {!initial && (
            <button type="button" className="gf-btn" title="Suggest another name" aria-label="Suggest another name" data-testid="group-name-shuffle" onClick={() => setName(generateGroupName(takenNames))}>
              <Ico as={Shuffle} size={13} />
            </button>
          )}
        </span>
      </label>
      <div className="member-rows">
        {rows.map((r, i) => (
          <div className="member-block" key={i}>
            <div className="member-row">
              <input className="role" value={r.role} maxLength={60} onChange={(e) => set(i, { role: e.target.value })} placeholder="Role" data-testid={`group-role-${i}`} />
              <select value={r.fresh ? NEW_VALUE : r.key} onChange={(e) => (e.target.value === NEW_VALUE ? startFresh(i) : set(i, { key: e.target.value, fresh: undefined }))} data-testid={`group-wt-${i}`} disabled={busy}>
                <option value="">Choose a worktree…</option>
                {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                {r.key && !options.some((o) => o.key === r.key) && <option value={r.key}>(worktree no longer listed)</option>}
                <option value={NEW_VALUE}>＋ New worktree and branch…</option>
              </select>
              {rows.length > 1 && <button type="button" className="mini" title="Remove this member" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Ico as={X} size={12} /></button>}
            </div>
            {r.fresh && (
              <div className="fresh-box" data-testid={`group-fresh-${i}`}>
                {config.projects.length > 1 && (
                  <label>Project
                    <select value={r.fresh.projectId} onChange={(e) => { setFresh(i, { projectId: e.target.value, base: branches[e.target.value]?.defaultBranch ?? '' }); loadBranches(e.target.value) }} data-testid={`group-fresh-project-${i}`}>
                      {config.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </label>
                )}
                <label>New branch name
                  <input value={r.fresh.branch} onChange={(e) => setFresh(i, { branch: e.target.value })} placeholder="feature/auth-ui" data-testid={`group-fresh-branch-${i}`} spellCheck={false} />
                </label>
                <div className="field">Based on
                  <BranchSelect value={r.fresh.base} onChange={(b) => setFresh(i, { base: b })} branches={branches[r.fresh.projectId]?.branches ?? []} current={branches[r.fresh.projectId]?.current} defaultBranch={branches[r.fresh.projectId]?.defaultBranch} testid={`group-fresh-base-${i}`} />
                </div>
                <small>Folder: <code>{folderFor(r.fresh.branch) || '…'}</code> (created when you press {initial ? 'Save' : 'Create group'}).</small>
              </div>
            )}
          </div>
        ))}
        {rows.length < MAX_MEMBERS && <button type="button" className="mini" onClick={() => setRows((rs) => [...rs, { role: '', key: '' }])}><Ico as={Plus} size={12} /> Add member</button>}
      </div>
      {error && <pre className="err">{error}</pre>}
      <div className="row">
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="primary" disabled={!ready || busy} data-testid="group-create">{busy ? 'Working…' : initial ? 'Save' : 'Create group'}</button>
      </div>
    </form>
  )
}

function GroupDetail({ group, config, onWorktreesCreated, options, onChanged, onGone, onError, onOpenGroup }: { group: Group; config: Config; onWorktreesCreated: (projectIds: string[]) => void; options: WtOption[]; onChanged: () => Promise<void>; onGone: () => void; onError: (e: unknown) => void; onOpenGroup: (g: Group) => void }) {
  const [status, setStatus] = useState<ScopeStatusInfo | null>(null)
  const [result, setResult] = useState<ScopeImportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [showUnresolved, setShowUnresolved] = useState(false)
  const [adrNote, setAdrNote] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await window.api.groupScopeStatus(group.id))
    } catch (e) {
      onError(e)
    }
  }, [group.id, onError])
  useEffect(() => {
    setResult(null)
    void loadStatus()
  }, [loadStatus, group.referenceDir])
  // The originals may change while the app is in the background: re-compare when it comes back.
  useEffect(() => window.api.onFocus(() => void loadStatus()), [loadStatus])

  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    try {
      await f()
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }

  const labelFor = (m: GroupMember) => options.find((o) => o.key === `${m.projectId}|${m.worktreePath}`)?.label
  const changed = status?.items.filter((i) => i.state !== 'same') ?? []
  const unresolved = result?.unresolved ?? status?.unresolved ?? []
  const missed = unresolved.filter((u) => u.severity === 'missed')

  if (editing) {
    return (
      <GroupForm
        initial={group}
        config={config}
        onWorktreesCreated={onWorktreesCreated}
        options={options}
        onCancel={() => setEditing(false)}
        onError={onError}
        onSubmit={async (name, members) => {
          await window.api.groupUpdate(group.id, { name, members })
          await onChanged()
          setEditing(false)
        }}
      />
    )
  }

  return (
    <div className="group-detail" data-testid="group-detail">
      <div className="gd-head">
        <h4 data-testid="group-title">{group.name}</h4>
        <span className="gd-actions">
          <button type="button" className="primary" data-testid="group-open" title="Start a Claude in each member's worktree, side by side, attached to this group's folder" onClick={() => onOpenGroup(group)}>Open group</button>
          <button type="button" className="mini" onClick={() => setEditing(true)}>Edit</button>
          <button type="button" className="ibtn" title="Open the group's folder in Finder" data-testid="group-open-folder" onClick={() => void window.api.groupOpen(group.id, 'finder').catch(onError)}><Ico as={FolderOpen} size={14} /></button>
          <button type="button" className="ibtn" title="Open the group's folder in your editor" data-testid="group-open-editor" onClick={() => void window.api.groupOpen(group.id, 'editor').catch(onError)}><Ico as={Code} size={14} /></button>
          <button type="button" className="ibtn danger" title="Remove this group" data-testid="group-remove" onClick={() => setRemoving(true)}><Ico as={Trash2} size={14} /></button>
        </span>
      </div>

      {removing && (
        <div className="group-confirm" data-testid="group-remove-confirm">
          <span>Remove <b>{group.name}</b>? Its folder holds the scope copy, brief, contract and ADRs.</span>
          <button type="button" onClick={() => setRemoving(false)}>Cancel</button>
          <button type="button" data-testid="group-remove-keep" onClick={() => void guard(async () => { await window.api.groupRemove(group.id, false); await onChanged(); onGone() })}>Remove, keep the folder</button>
          <button type="button" className="danger" data-testid="group-remove-delete" onClick={() => void guard(async () => { await window.api.groupRemove(group.id, true); await onChanged(); onGone() })}>Remove and delete the folder</button>
        </div>
      )}

      <section>
        <h5>Members</h5>
        {group.members.map((m, i) => (
          <div className="gd-member" key={i}>
            <b>{m.role}</b>
            {labelFor(m) ? <span>{labelFor(m)}</span> : <span className="err-text">worktree no longer listed</span>}
          </div>
        ))}
      </section>

      <section>
        <h5>Scope (copied word for word into this group)</h5>
        <div className="hint tight">Pick the folder the original scope lives in, then add the feature file and the task files by hand. The app follows their pointers and copies each referenced section. The original is only read, never changed, and sessions never see it.</div>
        <div className="gd-ref">
          <span className="path" data-testid="group-reference">{group.referenceDir ?? 'No scope folder chosen yet'}</span>
          <button type="button" className="mini" data-testid="group-choose-ref" disabled={busy} onClick={() => void guard(async () => { await window.api.groupChooseReference(group.id); await onChanged() })}>{group.referenceDir ? 'Change…' : 'Choose folder…'}</button>
        </div>
        {group.referenceDir && (
          <>
            <div className="gd-entries" data-testid="group-entries">
              {(group.scopeEntries ?? []).map((e) => (
                <div className="gd-entry" key={e}>
                  <Ico as={FileText} size={12} />
                  <span>{e}</span>
                  <button type="button" className="mini" title="Remove from the import" onClick={() => void guard(async () => { await window.api.groupRemoveScopeEntry(group.id, e); await onChanged() })}><Ico as={X} size={11} /></button>
                </div>
              ))}
              {!group.scopeEntries?.length && <span className="hint">No files added yet.</span>}
            </div>
            <div className="row left">
              <button type="button" data-testid="group-add-scope" disabled={busy} onClick={() => void guard(async () => { await window.api.groupPickScope(group.id); await onChanged() })}><Ico as={Plus} size={13} /> Add files…</button>
              <button
                type="button"
                className="primary"
                data-testid="group-import"
                disabled={busy || !group.scopeEntries?.length}
                onClick={() => void guard(async () => { setResult(await window.api.groupImportScope(group.id)); await loadStatus() })}
              >
                <Ico as={RefreshCw} size={13} className={busy ? 'spin' : ''} /> {status ? 'Re-import scope' : 'Import scope'}
              </button>
            </div>
          </>
        )}

        {status && (
          <div className="gd-status" data-testid="group-scope-summary">
            <div>
              <b>{status.items.filter((i) => i.kind === 'entry').length}</b> files · <b>{status.items.filter((i) => i.kind === 'slice').length}</b> sections · about <b>{status.items.reduce((a, i) => a + i.tokens, 0).toLocaleString('en-US')}</b> tokens in full · copied {timeAgo(Date.parse(status.importedAt))}
            </div>
            <div className="hint tight">Sessions read <code>scope/SCOPE-INDEX.md</code> first and open only the sections they need.</div>
            {changed.length > 0 && (
              <div className="gd-warn" data-testid="group-scope-changed">
                {changed.length} original{changed.length === 1 ? '' : 's'} changed or went missing since copied: {changed.slice(0, 4).map((i) => i.section ?? i.source).join(', ')}{changed.length > 4 ? '…' : ''}. Re-import to refresh the copy.
              </div>
            )}
            {changed.length === 0 && <div className="gd-ok" data-testid="group-scope-uptodate">The copy matches the originals.</div>}
            {missed.length > 0 && (
              <div className="gd-warn" data-testid="scope-unresolved">
                <button type="button" className="linkish" onClick={() => setShowUnresolved((v) => !v)}>{missed.length} pointer{missed.length === 1 ? '' : 's'} could not be followed {showUnresolved ? '▾' : '▸'}</button>
                {showUnresolved && (
                  <ul>
                    {missed.map((u, i) => <li key={i}><code>{u.raw}</code> in {u.from}: {u.reason}</li>)}
                  </ul>
                )}
              </div>
            )}
            {status.truncated && <div className="gd-warn">The import stopped at its size limit. Add fewer files or point at smaller sections.</div>}
          </div>
        )}
      </section>

      <section>
        <h5>Decisions (ADRs)</h5>
        <div className="hint tight">Everything in a group is scratch except the architecture decisions in <code>decisions/</code>. When the feature is done, copy them somewhere permanent, then remove the group.</div>
        <div className="row left">
          <button
            type="button"
            data-testid="group-keep-adrs"
            disabled={busy}
            onClick={() => void guard(async () => {
              const r = await window.api.groupKeepAdrs(group.id)
              if (r) setAdrNote(`${r.copied.length} copied to ${r.dir}${r.skipped.length ? `; ${r.skipped.length} already there (not overwritten)` : ''}.${r.copied.length + r.skipped.length === 0 ? ' There are no ADRs yet.' : ''}`)
            })}
          >Keep the ADRs…</button>
        </div>
        {adrNote && <div className="gd-ok" data-testid="group-adr-note">{adrNote}</div>}
      </section>
    </div>
  )
}
