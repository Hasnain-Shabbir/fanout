import { useEffect, useRef } from 'react'

const DELAY_MS = 1000

/**
 * Saves edited files a moment after typing stops. A save that is refused (the file changed on disk) leaves the draft, and
 * is tried again only after more typing: nothing is ever overwritten without the user's choice.
 */
export function useAutoSave(enabled: boolean, drafts: Record<string, string>, skip: string[], save: (path: string) => void) {
  const latest = useRef({ skip, save })
  latest.current = { skip, save }
  useEffect(() => {
    if (!enabled || !Object.keys(drafts).length) return
    const wait = setTimeout(() => {
      for (const path of Object.keys(drafts)) if (!latest.current.skip.includes(path)) latest.current.save(path)
    }, DELAY_MS)
    return () => clearTimeout(wait)
  }, [enabled, drafts])
}
