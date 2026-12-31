import { withDictation } from '@shared/speech'
import { useEffect, useRef, useState } from 'react'

/** `starting` until the helper says it hears; words spoken before that are lost, so the button must not look live yet. */
export type Voice = 'off' | 'starting' | 'listening' | 'stopping'

/** The mic button: click to listen, click to stop. The words go into the draft; nothing is sent. */
export function useDictation(chatId: string, usable: boolean, draft: string, setDraft: (text: string) => void, onError: (e: unknown) => void) {
  const [available, setAvailable] = useState(false)
  const [state, setState] = useState<Voice>('off')
  /** The draft from before listening; null when events are not wanted. */
  const before = useRef<string | null>(null)

  const end = () => {
    before.current = null
    setState('off')
  }
  /** Drop it: the draft stays as it is now. */
  const cancel = () => {
    if (before.current === null) return
    end()
    window.api.speech.cancel(chatId).catch(onError)
  }

  useEffect(() => {
    if (usable) window.api.speech.available().then(setAvailable, () => setAvailable(false))
    else cancel()
  }, [usable]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const off = window.api.speech.onEvent((id, event) => {
      if (id !== chatId || before.current === null) return
      if (event.type === 'ready') setState((s) => (s === 'starting' ? 'listening' : s))
      if (event.type === 'text') setDraft(withDictation(before.current, event.text))
      if (event.type === 'error') onError(new Error(event.message))
      if (event.type === 'done' || event.type === 'error') end()
    })
    return () => {
      off()
      if (before.current !== null) window.api.speech.cancel(chatId).catch(() => {})
    }
  }, [chatId]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    // Nothing has been heard yet (the permission question may still be open).
    if (state === 'starting') return cancel()
    // Stopping keeps listening for the last words; `done` ends it.
    if (state === 'listening') {
      setState('stopping')
      window.api.speech.stop(chatId).catch(onError)
      return
    }
    before.current = draft
    setState('starting')
    window.api.speech.start(chatId).catch((e) => {
      end()
      onError(e)
    })
  }

  return { available, state, toggle, cancel }
}
