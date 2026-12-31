import type { Settings } from '@shared/types'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { BookOpenText, Code, ExternalLink, Save, X, WrapText } from 'lucide-react'
import { Ico } from '../../components/ui/primitives'
import { Markdown } from '../../components/ui/Markdown'
import { CodeEditor } from './CodeEditor'
import { FileTypeIcon } from '../../components/ui/MaterialIcon'
import { useAutoSave } from './useAutoSave'
import { useExplorerSync } from './useExplorerSync'

interface Props {
  wordWrap: boolean
  autoSave: boolean
  onEditorSettings: (patch: Partial<Pick<Settings, 'editorWordWrap' | 'editorAutoSave'>>) => void
  projectId: string
  worktreePath: string
  visible: boolean
  rect: CSSProperties
  onFocusPane: () => void
  onError: (e: unknown) => void
  /** Ask to show this file in place (expand its folders, scroll to it, highlight it); `open` also opens it, at `line`. A new object = a new request. */
  reveal?: FilesReveal | null
  /** The file now shown (the explorer highlights it). */
  onActive: (path: string | null) => void
  /** A save can change git status, so the explorer re-reads. */
  onSaved: () => void
  /** True while any open file has unsaved edits (closing the tab asks first). */
  onDirtyChange: (dirty: boolean) => void
}

export interface FilesReveal {
  path: string
  n: number
  open?: boolean
  line?: number
}

const CHANGED = 'CHANGED_ON_DISK'
const MARKDOWN = /\.(md|markdown|mdx)$/i
/** One open file: what was on disk when read (and its mtime, which a save is checked against). */
interface Doc {
  disk: string
  mtimeMs: number
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/**
 * The editor of one worktree: files opened from the sidebar explorer as tabs in CodeMirror. Only existing text files can be
 * edited and saved (`files:read|write`, checked inside the worktree in main; a save is refused if the file changed on disk
 * meanwhile). "Open in editor" still hands the file to VS Code through `link:open`. Re-reads on show, focus and save: no timers.
 */
export function FilesView({ projectId, worktreePath, visible, rect, onFocusPane, onError, reveal, onActive, onSaved, onDirtyChange, wordWrap, autoSave, onEditorSettings }: Props) {
  const [docs, setDocs] = useState<Record<string, Doc>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [tabs, setTabs] = useState<string[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [previews, setPreviews] = useState<ReadonlySet<string>>(new Set()) // markdown files shown rendered
  const docsRef = useRef(docs)
  docsRef.current = docs
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts
  const activeRef = useRef(active)
  activeRef.current = active

  const opened = useRef(0)
  const [goto, setGoto] = useState<{ path: string; line: number; n: number } | null>(null)
  useEffect(() => {
    // Opening goes through files:read (checked in main), so an ignored file that the tree does not list still opens.
    if (!reveal?.open || opened.current === reveal.n) return
    opened.current = reveal.n
    void openFile(reveal.path).then(() => setGoto(reveal.line ? { path: reveal.path, line: reveal.line, n: reveal.n } : null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal])

  useEffect(() => onActive(active), [active, onActive])

  const openInVsCode = (path: string) => void window.api.openLink(projectId, worktreePath, { path }).catch(onError)

  const anyDirty = Object.keys(drafts).length > 0
  useEffect(() => onDirtyChange(anyDirty), [anyDirty, onDirtyChange])
  const dropDraft = (path: string) => setDrafts(({ [path]: _d, ...rest }) => rest)

  const { gone, setGone, restore } = useExplorerSync({ projectId, worktreePath, docsRef, draftsRef, activeRef, setDocs, setDrafts, setTabs, setActive, setConflict, onError, onSaved })

  const openFile = async (path: string) => {
    setConflict(false)
    if (docsRef.current[path]) {
      setActive(path)
      return
    }
    try {
      const r = await window.api.readFile(projectId, worktreePath, path)
      setDocs((d) => ({ ...d, [path]: { disk: r.content, mtimeMs: r.mtimeMs } }))
      setTabs((t) => (t.includes(path) ? t : [...t, path]))
      setActive(path)
    } catch (e) {
      onError(e) // binary, too large or outside the worktree: "Open in editor" is still available from the row menu of VS Code
    }
  }

  const closeTab = (path: string) => {
    if (path in draftsRef.current && !window.confirm(`${path} has unsaved edits. Close it and lose them?`)) return
    dropDraft(path)
    setGone((g) => g.filter((p) => p !== path))
    setDocs(({ [path]: _d, ...rest }) => rest)
    setTabs((t) => {
      const i = t.indexOf(path)
      const next = t.filter((x) => x !== path)
      if (activeRef.current === path) setActive(next[Math.min(i, next.length - 1)] ?? null)
      return next
    })
    setConflict(false)
  }

  const doc = active ? docs[active] : undefined
  const text = active && doc ? (drafts[active] ?? doc.disk) : ''
  const unsaved = !!active && !!doc && active in drafts
  const trashed = !!active && gone.includes(active)
  const markdown = !!active && MARKDOWN.test(active)
  const preview = markdown && previews.has(active!)
  const togglePreview = () => setPreviews((p) => {
    const next = new Set(p)
    if (!next.delete(active!)) next.add(active!)
    return next
  })
  // ⇧⌘V as in VS Code; taken before the editor and the menu's "paste and match style".
  const onKeys = (e: React.KeyboardEvent) => {
    if (!markdown || !e.metaKey || !e.shiftKey || e.altKey || e.ctrlKey || e.code !== 'KeyV') return
    e.preventDefault()
    e.stopPropagation()
    togglePreview()
  }
  const previewRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (preview) previewRef.current?.focus()
  }, [preview, active])

  const save = async (force = false, path = activeRef.current) => {
    const d = path ? docsRef.current[path] : undefined
    if (!path || !d || !(path in draftsRef.current)) return
    if (gone.includes(path)) return void restore(path)
    const content = draftsRef.current[path]
    setBusy(true)
    try {
      const mtimeMs = await window.api.writeFile(projectId, worktreePath, path, content, d.mtimeMs, force)
      setDocs((all) => ({ ...all, [path]: { disk: content, mtimeMs } }))
      // More may have been typed while the file was being written: that stays a draft.
      setDrafts((all) => (all[path] === content ? Object.fromEntries(Object.entries(all).filter(([k]) => k !== path)) : all))
      if (path === activeRef.current) setConflict(false)
      onSaved()
    } catch (e) {
      if (errMsg(e).includes(CHANGED)) {
        if (path === activeRef.current) setConflict(true)
      }
      else onError(e)
    } finally {
      setBusy(false)
    }
  }

  useAutoSave(autoSave, drafts, conflict && active ? [...gone, active] : gone, (path) => void save(false, path))

  const reloadActive = async () => {
    const path = activeRef.current
    if (!path) return
    try {
      const r = await window.api.readFile(projectId, worktreePath, path)
      setDocs((all) => ({ ...all, [path]: { disk: r.content, mtimeMs: r.mtimeMs } }))
      dropDraft(path)
      setConflict(false)
    } catch (e) {
      onError(e)
    }
  }

  // A session may have written the open file: pick that up when the tab is shown or the window regains focus. Unsaved edits are never replaced silently.
  const syncActive = useCallback(async () => {
    const path = activeRef.current
    const d = path ? docsRef.current[path] : undefined
    if (!path || !d) return
    try {
      const r = await window.api.readFile(projectId, worktreePath, path)
      if (r.mtimeMs === d.mtimeMs) return
      if (path in draftsRef.current) setConflict(true)
      else setDocs((all) => ({ ...all, [path]: { disk: r.content, mtimeMs: r.mtimeMs } }))
    } catch {
      /* deleted or unreadable: leave the open copy, a save will report it */
    }
  }, [projectId, worktreePath])

  useEffect(() => {
    if (!visible) return
    void syncActive()
    window.addEventListener('focus', syncActive)
    return () => window.removeEventListener('focus', syncActive)
  }, [visible, syncActive])
  const style = { ...rect, display: visible ? 'flex' : 'none' } as CSSProperties
  return (
    <div className="filesview" data-testid="files-view" data-visible={visible} style={style} onMouseDown={onFocusPane} onKeyDownCapture={onKeys}>
      <div className="fv-main" data-testid="fv-main">
        {tabs.length > 0 && (
          <div className="fv-tabs" role="tablist">
            {tabs.map((path) => (
              <div key={path} role="tab" aria-selected={active === path} className={`fv-tab ${active === path ? 'on' : ''}`} data-testid="fv-tab" data-path={path} title={path} onClick={() => { setActive(path); setConflict(false) }}>
                <FileTypeIcon name={path.slice(path.lastIndexOf('/') + 1)} size={14} />
                <span className="fv-tab-name">{path.slice(path.lastIndexOf('/') + 1)}</span>
                {path in drafts ? <span className="fv-dot" title="Unsaved changes" data-testid="fv-tab-dirty" /> : null}
                <button type="button" className="fv-tab-x" aria-label={`Close ${path}`} data-testid="fv-tab-close" onClick={(e) => { e.stopPropagation(); closeTab(path) }}><Ico as={X} size={12} /></button>
              </div>
            ))}
          </div>
        )}
        {active && doc ? (
          <>
            <div className="diff-bar">
              <span className="diff-sum"><code>{active}</code>{unsaved ? ' · unsaved' : ''}</span>
              <span className="diff-bar-actions">
                {markdown && (
                  <button type="button" className={`gf-btn ${preview ? 'on' : ''}`} title={preview ? 'Back to the text (⇧⌘V)' : 'Show it formatted (⇧⌘V)'} aria-pressed={preview} data-testid="fv-preview" onClick={togglePreview}>
                    <Ico as={preview ? Code : BookOpenText} size={13} /> {preview ? 'Source' : 'Preview'}
                  </button>
                )}
                <button type="button" className={`gf-btn ${wordWrap ? 'on' : ''}`} title="Word wrap (⌥Z)" aria-pressed={wordWrap} data-testid="fv-wrap" onClick={() => onEditorSettings({ editorWordWrap: !wordWrap })}><Ico as={WrapText} size={13} /></button>
                <button type="button" className={`gf-btn ${autoSave ? 'on' : ''}`} title="Save by itself a second after you stop typing" aria-pressed={autoSave} data-testid="fv-autosave" onClick={() => onEditorSettings({ editorAutoSave: !autoSave })}>Auto save</button>
                <button type="button" className="gf-btn" title="Save (⌘S)" data-testid="fv-save" disabled={!unsaved || busy} onClick={() => void save()}><Ico as={Save} size={13} /> Save</button>
                <button type="button" className="gf-btn" title="Open this file in your code editor" data-testid="fv-open-vscode" onClick={() => openInVsCode(active)}><Ico as={ExternalLink} size={13} /></button>
              </span>
            </div>
            {trashed && (
              <div className="gf-conflict" role="alert" data-testid="fv-gone">
                <span>This file was moved to the Trash. Your unsaved edits are still here.</span>
                <button type="button" className="gf-btn" data-testid="fv-restore" onClick={() => void restore(active)}>Save it again</button>
                <button type="button" className="gf-btn" data-testid="fv-discard" onClick={() => closeTab(active)}>Discard</button>
              </div>
            )}
            {conflict && !trashed && (
              <div className="gf-conflict" role="alert" data-testid="fv-conflict">
                <span>This file changed on disk (a session or another editor wrote it).</span>
                <button type="button" className="gf-btn" data-testid="fv-reload" onClick={() => void reloadActive()}>Reload (drop my edits)</button>
                <button type="button" className="gf-btn" data-testid="fv-overwrite" onClick={() => void save(true)}>Overwrite</button>
              </div>
            )}
            <div className="fv-editor">
              {preview && (
                <div className="fv-preview" ref={previewRef} tabIndex={-1} data-testid="fv-markdown">
                  <div className="md"><Markdown text={text} /></div>
                </div>
              )}
              <CodeEditor
                key={active}
                path={active}
                value={text}
                wrap={wordWrap}
                onToggleWrap={() => onEditorSettings({ editorWordWrap: !wordWrap })}
                onChange={(v) => setDrafts(({ [active]: _d, ...rest }) => (v === doc.disk ? rest : { ...rest, [active]: v }))}
                onSave={() => void save()}
                goto={goto?.path === active ? goto : null}
              />
            </div>
          </>
        ) : (
          <div className="hint" style={{ padding: 16 }}>Pick a file in the Explorer (left sidebar) to read or edit it here. ⌘S saves. It is a quick look at your worktrees, not a replacement for your editor.</div>
        )}
      </div>
    </div>
  )
}
