import type { Config } from '@shared/types'
import { useRef, type MutableRefObject } from 'react'
import { initialLayout, type Layout } from '../../lib/panes'
import { rehome, type Screens } from '../../lib/screens'

interface Deps {
  configRef: MutableRefObject<Config | null>
  setConfig: (c: Config) => void
  layoutRef: MutableRefObject<Layout>
  setLayout: (l: Layout) => void
  termsRef: MutableRefObject<{ id: string; projectId: string }[]>
}

/** One pane layout per space. The layout on screen is the normal `layout` state; the others wait here. */
export function useScreens({ configRef, setConfig, layoutRef, setLayout, termsRef }: Deps) {
  const screenRef = useRef('')
  const hidden = useRef<Screens>({})

  const screenOf = (projectId: string) => configRef.current?.projects.find((p) => p.id === projectId)?.spaceId ?? ''

  const put = (l: Layout) => {
    layoutRef.current = l
    setLayout(l)
  }
  const swap = (to: string) => {
    if (to === screenRef.current) return
    const { [to]: next, ...rest } = hidden.current
    hidden.current = { ...rest, [screenRef.current]: layoutRef.current }
    screenRef.current = to
    put(next ?? initialLayout())
  }
  const setView = (view: string | null) => {
    const c = configRef.current
    if (!c || (c.ui.activeSpace ?? null) === view) return
    const next = { ...c, ui: { ...c.ui, activeSpace: view ?? undefined } }
    configRef.current = next
    setConfig(next)
    void window.api.setSpace(view)
  }

  /** The rail: show one space, or everything (`null`, which leaves the screen as it is). */
  const selectSpace = (id: string | null) => {
    setView(id)
    if (id) swap(id)
  }
  /** Before showing anything of a project: bring up the screen it lives on. */
  const showScreenOf = (projectId: string) => {
    const to = screenOf(projectId)
    if (to === screenRef.current) return
    swap(to)
    if (configRef.current?.ui.activeSpace) setView(to || null)
  }
  /** Change the layout a project lives on, even if another one is on screen by now. */
  const updateScreenOf = (projectId: string, f: (l: Layout) => Layout) => {
    const key = screenOf(projectId)
    if (key === screenRef.current) put(f(layoutRef.current))
    else hidden.current = { ...hidden.current, [key]: f(hidden.current[key] ?? initialLayout()) }
  }
  /** For changes that concern one terminal wherever it is (closed, restarted). */
  const updateAllScreens = (f: (l: Layout) => Layout) => {
    hidden.current = Object.fromEntries(Object.entries(hidden.current).map(([k, l]) => [k, f(l)]))
    put(f(layoutRef.current))
  }
  /** Call with `configRef` already current, after projects or spaces changed. */
  const rearrange = () => {
    const c = configRef.current
    if (!c) return
    const all = rehome({ ...hidden.current, [screenRef.current]: layoutRef.current }, (id) => screenOf(termsRef.current.find((t) => t.id === id)?.projectId ?? ''))
    const exists = (k: string) => k === '' || c.spaces.some((s) => s.id === k)
    const view = c.ui.activeSpace
    const current = view ?? (exists(screenRef.current) ? screenRef.current : '')
    const { [current]: shown, ...rest } = all
    hidden.current = Object.fromEntries(Object.entries(rest).filter(([k]) => exists(k)))
    screenRef.current = current
    put(shown ?? initialLayout())
  }

  /** Every screen with the one it is showing. */
  const allScreens = () => ({ screen: screenRef.current, screens: { ...hidden.current, [screenRef.current]: layoutRef.current } as Screens })
  /** Replace all screens (reopening the last session). The one already showing stays in view. */
  const loadScreens = (screens: Screens, screen: string) => {
    const current = configRef.current?.ui.activeSpace ?? screen
    const { [current]: shown, ...rest } = screens
    hidden.current = rest
    screenRef.current = current
    put(shown ?? initialLayout())
  }

  return { allScreens, loadScreens, screenRef, screenOf, selectSpace, showScreenOf, updateScreenOf, updateAllScreens, rearrange }
}
