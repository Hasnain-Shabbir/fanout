import { reviewOrder } from '@shared/review'
import type { DiffMode, FileDiff, ReviewSummary } from '@shared/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { errMsg } from '../../app/helpers'

/** The files of one review in reading order, the file being read and its patch. Re-reads on open, mode change and focus. */
export function useReview(projectId: string, path: string) {
  const [mode, setMode] = useState<DiffMode>('branch')
  const [summary, setSummary] = useState<ReviewSummary | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [patch, setPatch] = useState<FileDiff | null>(null)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0) // drops answers to superseded requests
  const files = useMemo(() => reviewOrder(summary?.files ?? []), [summary])
  const current = files.find((f) => f.path === selected)

  const load = useCallback(async () => {
    const my = ++seq.current
    try {
      const s = await window.api.reviewSummary(projectId, path, mode)
      if (my !== seq.current) return
      const ordered = reviewOrder(s.files)
      setSummary(s)
      setError(null)
      setSelected((sel) => (ordered.some((f) => f.path === sel) ? sel : ((ordered.find((f) => !f.reviewed) ?? ordered[0])?.path ?? null)))
    } catch (e) {
      if (my !== seq.current) return
      setSummary(null)
      setError(errMsg(e))
    }
  }, [projectId, path, mode])

  useEffect(() => {
    void load()
    return window.api.onFocus(() => void load())
  }, [load])

  // A new signature means the content changed, so the patch is read again.
  useEffect(() => {
    let live = true
    setPatch(null)
    if (selected && current) window.api.diffFile(projectId, path, mode, selected).then((p) => live && setPatch(p), (e) => live && setError(errMsg(e)))
    return () => { live = false }
  }, [projectId, path, mode, selected, current?.sig]) // eslint-disable-line react-hooks/exhaustive-deps

  /** `order` is what Next and Previous walk: the file list, or the steps of a flow. */
  const step = (by: number, order = files.map((f) => f.path)) => {
    const next = order[Math.max(0, Math.min(order.length - 1, order.indexOf(selected ?? '') + by))]
    if (next) setSelected(next)
  }

  const toggleMark = async (order = files.map((f) => f.path)) => {
    if (!current) return
    const next = order[order.indexOf(current.path) + 1]
    try {
      await window.api.reviewMark(projectId, path, mode, current.path, current.sig, !current.reviewed)
      // Moves on only if the reader has not picked another file meanwhile.
      if (!current.reviewed && next) setSelected((sel) => (sel === current.path ? next : sel))
      await load()
    } catch (e) {
      await load()
      setError(errMsg(e))
    }
  }

  return { mode, setMode, summary, files, current, selected, setSelected, patch, error, step, toggleMark }
}
