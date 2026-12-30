import type { SearchFile } from '@shared/search'
import { CaseSensitive, ChevronRight, Ellipsis, Regex, ReplaceAll, WholeWord } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { errMsg } from '../../app/helpers'
import { IconButton } from '../../components/ui/primitives'
import { editorsFor } from '../files/editorRegistry'
import { SearchResults } from './SearchResults'
import { useSearch } from './useSearch'

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

export function SearchPanel({ projectId, worktreePath, refreshKey, focusTick, onOpen, onReplaced, onError }: {
  projectId: string
  worktreePath: string
  refreshKey: string
  /** Bumped by ⇧⌘F: put the cursor in the search box. */
  focusTick: number
  onOpen: (path: string, line: number) => void
  onReplaced: () => void
  onError: (e: unknown) => void
}) {
  const { form, found, error, busy, current, set, setReplacement, rerun } = useSearch(projectId, worktreePath, refreshKey)
  const { query, replacement } = form
  const [filters, setFilters] = useState(!!(query.include || query.exclude))
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const [outcome, setOutcome] = useState('')
  const [replacing, setReplacing] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    box.current?.focus()
    box.current?.select()
  }, [focusTick])
  useEffect(() => {
    setDismissed(new Set())
    setOutcome('')
  }, [query])

  const files = found?.files.filter((f) => !dismissed.has(f.path)) ?? []
  const total = files.reduce((n, f) => n + f.count, 0)

  const replaceAll = async (targets: SearchFile[]) => {
    if (!found || found.form.replacement === null) return
    const editors = editorsFor(`${projectId}::${worktreePath}`)
    const unsaved = targets.filter((f) => editors?.unsavedUnder(f.path).length).map((f) => f.path)
    if (unsaved.length) return onError(new Error(`Save or close first, they have unsaved edits: ${unsaved.join(', ')}`))
    const what = `Replace ${plural(total, 'match', 'matches')} in ${plural(targets.length, 'file')}?`
    const more = found.truncated ? '\n\nThe search stopped early: only the listed files are changed.' : ''
    if (!window.confirm(`${what}\n\nThe files are saved right away. Fanout cannot undo this.${more}`)) return
    setReplacing(true)
    try {
      const r = await window.api.replace(projectId, worktreePath, found.form.query, found.form.replacement, targets.map(({ path, mtimeMs }) => ({ path, mtimeMs })))
      editors?.reload(targets.map((f) => f.path))
      const skipped = r.failed.map((f) => `${f.path}: ${f.error}`).join('\n')
      setOutcome(`Replaced ${plural(r.replaced, 'match', 'matches')} in ${plural(r.files, 'file')}.${skipped ? `\nNot changed:\n${skipped}` : ''}`)
      onReplaced() // bumps the refresh key, so the search runs again
    } catch (e) {
      onError(new Error(errMsg(e)))
    } finally {
      setReplacing(false)
    }
  }

  return (
    <div className="search-panel" data-testid="search-panel">
      <div className="search-form">
        <IconButton icon={ChevronRight} size={13} className={`search-expand ${replacement === null ? '' : 'open'}`} title="Replace" testid="search-toggle-replace" onClick={() => setReplacement(replacement === null ? '' : null)} />
        <div className="search-boxes">
          <div className="search-box">
            <input ref={box} value={query.query} placeholder="Search" aria-label="Search in files" data-testid="search-input" spellCheck={false} onChange={(e) => set({ query: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && rerun()} />
            <IconButton icon={CaseSensitive} size={14} title="Match case" on={query.matchCase} testid="search-case" onClick={() => set({ matchCase: !query.matchCase })} />
            <IconButton icon={WholeWord} size={14} title="Match whole word" on={query.wholeWord} testid="search-word" onClick={() => set({ wholeWord: !query.wholeWord })} />
            <IconButton icon={Regex} size={14} title="Regular expression" on={query.regex} testid="search-regex" onClick={() => set({ regex: !query.regex })} />
          </div>
          {replacement !== null && (
            <div className="search-box">
              <input value={replacement} placeholder="Replace" aria-label="Replace with" data-testid="search-replace" spellCheck={false} onChange={(e) => setReplacement(e.target.value)} />
              <IconButton icon={ReplaceAll} size={14} title="Replace all" testid="search-replace-all" disabled={!current || replacing || !files.length} onClick={() => void replaceAll(files)} />
            </div>
          )}
          {filters && (
            <>
              <input value={query.include} placeholder="Include: src, *.ts" aria-label="Files to include" data-testid="search-include" spellCheck={false} onChange={(e) => set({ include: e.target.value })} />
              <input value={query.exclude} placeholder="Exclude: *.test.ts, dist" aria-label="Files to exclude" data-testid="search-exclude" spellCheck={false} onChange={(e) => set({ exclude: e.target.value })} />
            </>
          )}
        </div>
      </div>
      <div className="search-summary">
        <span data-testid="search-summary">
          {busy ? 'Searching…' : found ? (total ? `${plural(total, 'match', 'matches')} in ${plural(files.length, 'file')}${found.truncated ? ' (stopped early, refine the search)' : ''}` : 'No matches') : ''}
        </span>
        <IconButton icon={Ellipsis} size={13} title="Files to include and exclude" on={filters} testid="search-filters" onClick={() => setFilters((f) => !f)} />
      </div>
      {error && <div className="hint err-text" data-testid="search-error">{error}</div>}
      {outcome && <div className="hint search-outcome" data-testid="search-outcome">{outcome}</div>}
      <SearchResults files={files} onOpen={onOpen} onDismiss={(path) => setDismissed((d) => new Set(d).add(path))} />
    </div>
  )
}
