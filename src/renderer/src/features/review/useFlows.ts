import type { FlowView } from '@shared/flows'
import type { DiffMode, ReviewSummary } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { errMsg } from '../../app/helpers'

/** The saved flows of this review, re-read whenever the changes are, and the one Claude call that builds them. */
export function useFlows(projectId: string, path: string, mode: DiffMode, summary: ReviewSummary | null) {
  const [flows, setFlows] = useState<FlowView | null>(null)
  const [building, setBuilding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scope = useRef(mode) // an answer for the other mode is dropped
  scope.current = mode

  useEffect(() => {
    setFlows(null)
    setError(null)
  }, [mode])

  useEffect(() => {
    if (!summary || summary.mode !== mode) return
    let live = true
    window.api.flows(projectId, path, mode).then((f) => live && setFlows(f), (e) => live && setError(errMsg(e)))
    return () => { live = false }
  }, [projectId, path, mode, summary])

  const build = async () => {
    setBuilding(true)
    setError(null)
    try {
      const f = await window.api.buildFlows(projectId, path, mode)
      if (scope.current !== mode) return null
      setFlows(f)
      return f
    } catch (e) {
      if (scope.current === mode) setError(errMsg(e))
      return null
    } finally {
      setBuilding(false)
    }
  }

  return { flows, building, error, build }
}
