import type { SearchQuery, SearchResult } from '@shared/search'
import { useEffect, useRef, useState } from 'react'
import { errMsg } from '../../app/helpers'

const EMPTY: SearchQuery = { query: '', regex: false, matchCase: false, wholeWord: false, include: '', exclude: '' }
interface Form {
  query: SearchQuery
  /** Null while the replace row is closed; '' is a valid replacement (delete). */
  replacement: string | null
}
/** What was typed per worktree, so switching the sidebar to another view and back loses nothing (memory only). */
const forms = new Map<string, Form>()

export interface Found extends SearchResult {
  /** The inputs these results are for. */
  form: Form
}

export function useSearch(projectId: string, worktreePath: string, refreshKey: string) {
  const key = `${projectId}::${worktreePath}`
  const [form, setForm] = useState<Form>(() => forms.get(key) ?? { query: EMPTY, replacement: null })
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [again, setAgain] = useState(0)
  const request = useRef(0)
  forms.set(key, form)

  useEffect(() => {
    const n = ++request.current
    setError('')
    if (!form.query.query) {
      setFound(null)
      setBusy(false)
      return
    }
    setBusy(true)
    const wait = setTimeout(() => {
      window.api.search(projectId, worktreePath, form.query, form.replacement ?? undefined).then(
        (r) => {
          if (request.current !== n) return
          setFound({ ...r, form })
          setBusy(false)
        },
        (e) => {
          if (request.current !== n) return
          setFound(null)
          setError(errMsg(e))
          setBusy(false)
        }
      )
    }, 250)
    return () => clearTimeout(wait)
  }, [projectId, worktreePath, form, refreshKey, again])

  return {
    form,
    found,
    error,
    busy,
    /** The results belong to what is in the boxes now. */
    current: !busy && found?.form === form,
    set: (patch: Partial<SearchQuery>) => setForm((f) => ({ ...f, query: { ...f.query, ...patch } })),
    setReplacement: (replacement: string | null) => setForm((f) => ({ ...f, replacement })),
    rerun: () => setAgain((n) => n + 1)
  }
}
