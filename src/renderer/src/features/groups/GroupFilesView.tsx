import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Eye, FilePlus, FileText, Lock, Pencil, RefreshCw, Save, Trash2 } from 'lucide-react'
import type { GroupFileEntry } from '@shared/groupFiles'
import { validateGroupFilePath } from '@shared/groupFiles'
import { Ico } from '../../components/ui/primitives'

interface Props {
  groupId: string
  visible: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
  /** True while any file has unsaved edits (the tab asks before closing). */
  onDirtyChange: (dirty: boolean) => void
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const CHANGED = 'CHANGED_ON_DISK'
const PLUGINS = [remarkGfm]

interface Open {
  rel: string
  editable: boolean
  /** What is on disk as loaded (the text and the mtime a save is checked against). */
  disk: string
  mtimeMs: number
}

/**
 * Edit the files of one group folder (brief, contract, decisions, your own design/ERD notes) next to your sessions.
 * Drafts survive switching files (only closing the tab drops them). A save is refused by main if the file changed on disk
 * since it was read (Claude writes LOG/IMPLEMENTED too): you then choose Reload or Overwrite. Checked on show/focus and on
 * save, never on a timer. GROUP.md and scope/ are listed read-only. Markdown preview is the same inert renderer as the Reply tab.
 */
export function GroupFilesView({ groupId, visible, rect, onFocusPane, onError, onDirtyChange }: Props) {
  const [files, setFiles] = useState<GroupFileEntry[]>([])
  const [open, setOpen] = useState<Open | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [newName, setNewName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const openRef = useRef(open)
  openRef.current = open
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts

  const anyDirty = Object.keys(drafts).length > 0
  useEffect(() => onDirtyChange(anyDirty), [anyDirty, onDirtyChange])
  const text = open ? (drafts[open.rel] ?? open.disk) : ''
  const dirty = !!open && open.editable && text !== open.disk
  const dirtyOf = (rel: string) => rel in drafts && openRef.current?.rel !== rel ? true : openRef.current?.rel === rel && dirty

  const refreshList = useCallback(async () => {
    try {
      setFiles(await window.api.groupFiles(groupId))
    } catch (e) {
      onError(e)
    }
  }, [groupId, onError])

  const load = useCallback(
    async (rel: string) => {
      try {
        const r = await window.api.groupFileRead(groupId, rel)
        setOpen({ rel, editable: r.editable, disk: r.content, mtimeMs: r.mtimeMs })
        setConflict(false)
        setPreview(false)
      } catch (e) {
        onError(e)
      }
    },
    [groupId, onError]
  )

  // Re-read when the tab is shown and when the window regains focus; if the open file changed underneath unsaved edits, ask.
  const sync = useCallback(async () => {
    await refreshList()
    const cur = openRef.current
    if (!cur) return
    try {
      const r = await window.api.groupFileRead(groupId, cur.rel)
      if (r.mtimeMs === cur.mtimeMs) return
      if ((draftsRef.current[cur.rel] ?? cur.disk) === cur.disk) setOpen({ ...cur, disk: r.content, mtimeMs: r.mtimeMs })
      else setConflict(true)
    } catch {
      /* deleted or unreadable: the next list refresh drops it */
    }
  }, [groupId, refreshList])

  useEffect(() => {
    if (!visible) return
    void sync()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [visible, sync])

  const save = async (force = false) => {
    if (!open || !dirty) return
    setBusy(true)
    try {
      const mtimeMs = await window.api.groupFileWrite(groupId, open.rel, text, open.mtimeMs, force)
      setOpen({ ...open, disk: text, mtimeMs })
      setDrafts(({ [open.rel]: _d, ...rest }) => rest)
      setConflict(false)
      void refreshList()
    } catch (e) {
      if (errMsg(e).includes(CHANGED)) setConflict(true)
      else onError(e)
    } finally {
      setBusy(false)
    }
  }

  const reload = async () => {
    if (!open) return
    setDrafts(({ [open.rel]: _d, ...rest }) => rest)
    await load(open.rel)
  }

  const create = async () => {
    const name = (newName ?? '').trim()
    const v = validateGroupFilePath(name)
    if (!v.ok) return onError(new Error(v.error))
    try {
      const e = await window.api.groupFileCreate(groupId, v.value)
      setNewName(null)
      await refreshList()
      await load(e.rel)
    } catch (err) {
      onError(err)
    }
  }

  const remove = async () => {
    if (!open?.editable || !window.confirm(`Delete ${open.rel}? This cannot be undone.`)) return
    try {
      await window.api.groupFileDelete(groupId, open.rel)
      setDrafts(({ [open.rel]: _d, ...rest }) => rest)
      setOpen(null)
      await refreshList()
    } catch (e) {
      onError(e)
    }
  }

  const style = { ...rect, display: visible ? 'flex' : 'none' } as CSSProperties
  return (
    <div className="filesview gf" data-testid="group-files" data-visible={visible} style={style} onMouseDown={onFocusPane}>
      <div className="diff-bar">
        <span className="diff-sum">{open ? <code>{open.rel}</code> : 'Group files'}{open && !open.editable ? ' · read-only' : ''}{dirty ? ' · unsaved' : ''}</span>
        <span className="diff-bar-actions">
          {open?.editable && /\.md$/i.test(open.rel) && (
            <button type="button" className="gf-btn" title={preview ? 'Edit' : 'Preview markdown'} data-testid="gf-preview" onClick={() => setPreview((p) => !p)}>
              <Ico as={preview ? Pencil : Eye} size={13} /> {preview ? 'Edit' : 'Preview'}
            </button>
          )}
          <button type="button" className="gf-btn" title="Save (⌘S)" data-testid="gf-save" disabled={!dirty || busy} onClick={() => void save()}><Ico as={Save} size={13} /> Save</button>
          <button type="button" className="gf-btn" title="Delete this file" data-testid="gf-delete" disabled={!open?.editable} onClick={() => void remove()}><Ico as={Trash2} size={13} /></button>
          <button type="button" className="gf-btn" title="Re-read from disk" aria-label="Refresh" onClick={() => void sync()}><Ico as={RefreshCw} size={13} /></button>
        </span>
      </div>
      {conflict && (
        <div className="gf-conflict" role="alert" data-testid="gf-conflict">
          <span>This file changed on disk (a session may have written it).</span>
          <button type="button" className="gf-btn" data-testid="gf-reload" onClick={() => void reload()}>Reload (drop my edits)</button>
          <button type="button" className="gf-btn" data-testid="gf-overwrite" onClick={() => void save(true)}>Overwrite</button>
        </div>
      )}
      <div className="gf-body">
        <div className="gf-list" data-testid="gf-list">
          {files.map((f) => (
            <button type="button" key={f.rel} className={`gf-item ${open?.rel === f.rel ? 'on' : ''}`} data-testid="gf-item" data-rel={f.rel} title={f.editable ? f.rel : `${f.rel} (read-only)`} onClick={() => void load(f.rel)}>
              <Ico as={f.editable ? FileText : Lock} size={12} />
              <span className="gf-name">{f.rel}</span>
              {dirtyOf(f.rel) && <span className="fv-dot" title="Unsaved changes" />}
            </button>
          ))}
          {newName === null ? (
            <button type="button" className="gf-item gf-new" data-testid="gf-new" onClick={() => setNewName('')}><Ico as={FilePlus} size={12} /> New file…</button>
          ) : (
            <form className="gf-newform" onSubmit={(e) => { e.preventDefault(); void create() }}>
              <input autoFocus placeholder="design/erd.mmd" value={newName} data-testid="gf-newname" onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNewName(null)} />
            </form>
          )}
        </div>
        <div className="gf-main">
          {!open ? (
            <div className="hint">Pick a file to read or edit it. “New file…” adds one (.md, .txt, .json or .mmd). Sessions of this group see the same folder.</div>
          ) : preview ? (
            <div className="gf-md"><ReactMarkdown remarkPlugins={PLUGINS}>{text}</ReactMarkdown></div>
          ) : (
            <textarea
              className="gf-editor"
              data-testid="gf-editor"
              spellCheck={false}
              readOnly={!open.editable}
              value={text}
              onChange={(e) => {
                if (!open.editable) return
                const v = e.target.value
                setDrafts(({ [open.rel]: _d, ...rest }) => (v === open.disk ? rest : { ...rest, [open.rel]: v }))
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault()
                  void save()
                }
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
