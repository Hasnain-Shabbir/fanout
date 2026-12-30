import { useEffect, useRef, type UIEvent } from 'react'
import { stillFollowing } from '../../lib/follow'

/** Keeps the chat at the newest message, gliding there, until the reader scrolls up. */
export function useFollow(changes: unknown[], visible: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const top = useRef(0)
  const shown = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!visible) {
      shown.current = false
      return
    }
    if (!el || !following.current) return
    // Coming back to the tab, or a long history arriving at once, jumps: gliding over it all would be slow.
    const far = el.scrollHeight - el.scrollTop - el.clientHeight > el.clientHeight * 2
    const smooth = shown.current && !far && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    shown.current = true
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [...changes, visible]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    ref,
    onScroll: (e: UIEvent<HTMLDivElement>) => {
      following.current = stillFollowing(following.current, top.current, e.currentTarget)
      top.current = e.currentTarget.scrollTop
    },
    /** A message of one's own always goes to the bottom. */
    pin: () => {
      following.current = true
    }
  }
}
