import { useEffect, useMemo, useState } from 'react'
import { errMsg } from '../../app/helpers'
import { FileTypeIcon } from '../../components/ui/MaterialIcon'
import { fileSearchText, parseFileQuery } from '../../lib/fileQuery'
import { fuzzyRank } from '../../lib/fuzzy'

const SHOWN = 50

/** ⌘P: fuzzy-find a file of one worktree (the Files tab's own list: git, untracked included, ignored excluded). `name:42` opens at line 42. */
export function GoToFile({ projectId, worktreePath, label, onClose, onPick }: {
  projectId: string
  worktreePath: string
  label: string
  onClose: () => void
  onPick: (path: string, line?: number) => void
}) {
  const [paths, setPaths] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    let live = true
    window.api.listFiles(projectId, worktreePath).then((l) => live && setPaths(l.paths), (e) => live && setError(errMsg(e)))
    return () => {
      live = false
    }
  }, [projectId, worktreePath])
  const { text, line } = parseFileQuery(q)
  const items = useMemo(() => (paths ? fuzzyRank(paths, text, fileSearchText).slice(0, SHOWN) : []), [paths, text])
  useEffect(() => setIdx(0), [text])

  const pick = (path: string) => onPick(path, line)
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); pick(items[idx]) }
  }

  return (
    <div className="modal-bg switcher-bg" onMouseDown={onClose}>
      <div className="switcher" data-testid="goto-file" onMouseDown={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder={`Go to file in ${label}… (name:line)`} data-testid="goto-input" />
        <div className="switcher-list">
          {error && <div className="hint">{error}</div>}
          {!paths && !error && <div className="hint">Loading…</div>}
          {paths && items.length === 0 && <div className="hint">No matching file.</div>}
          {items.map((path, n) => {
            const i = path.lastIndexOf('/')
            return (
              <div key={path} className={`switcher-row ${n === idx ? 'sel' : ''}`} onMouseEnter={() => setIdx(n)} onClick={() => pick(path)} data-testid="goto-row" data-path={path}>
                <FileTypeIcon name={path.slice(i + 1)} />
                <span className="wt-name">{path.slice(i + 1)}</span>
                {i > 0 && <span className="goto-dir">{path.slice(0, i)}</span>}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
