import type { Project, Worktree } from '@shared/types'
import { useEffect, useRef } from 'react'
import { inView } from '@shared/spaces'
import { closePane, paneCount } from '../../lib/panes'
import { keyToAction } from '../../lib/shortcuts'
import { applyAppTheme } from '../../lib/theme'
import { cycleIndex, visibleWorktrees } from '../../lib/tree'
import type { M5 } from './usePanesGroups'

export function useShortcuts(m: M5) {
  const { config, setConfig, worktrees, snap, setToast, createFor, setCreateFor, removeFor, groupFor, setupFor, settingsOpen, setSettingsOpen, switcher, setSwitcher, setGoToFile, setSideView, setSearchFocus, hooksFor, workspaceOpen, cleanupOpen, serversOpen, workspacesOpen, contextFor, review, setReview, setUsage, layoutRef, configRef, bindingsRef, updateLayout, activeTerm, sel, openTerminal, openDiff, openGroupFiles, requestCloseTerm, openEditor, selProject, selWt, newInPane, splitPaneWith, jumpAttention } = m

  // ---- keyboard shortcuts (spec 4.7a). `act` is refreshed every render so handlers never see stale state. ----
  const act = useRef<(a: string) => void>(() => undefined)
  act.current = (action: string) => {
    const c = config
    if (!c) return
    // The review covers the window: other shortcuts would act on panes and tabs nobody can see.
    if (review) {
      if (action === 'open-review') return setReview(null)
      if (action !== 'next-attention') return
      setReview(null)
      return jumpAttention()
    }
    const dialogOpen = cleanupOpen || serversOpen || workspacesOpen || !!contextFor || switcher || createFor || removeFor || groupFor || setupFor || hooksFor || workspaceOpen
    if (action === 'quick-switch') return setSwitcher((v) => !v)
    if (action === 'go-to-file') return sel ? setGoToFile((v) => !v) : setToast('Open a worktree first: Go to file searches the focused worktree.')
    if (action === 'open-settings') {
      if (!dialogOpen) setSettingsOpen((v) => !v)
      return
    }
    if (dialogOpen || settingsOpen) return // a dialog owns the keyboard
    const visible = visibleWorktrees(inView(c.projects, c.ui.activeSpace ?? null), worktrees, c.ui.collapsed)
    const goto = (v?: { p: Project; wt: Worktree }) => v && void openTerminal(v.p, v.wt, 'claude')
    if (action.startsWith('jump:')) return goto(visible[Number(action.slice(5)) - 1])
    switch (action) {
      case 'search-files':
        if (!sel) return setToast('Open a worktree first: search looks through the focused worktree.')
        if (c.ui.sidebarHidden) act.current('toggle-sidebar')
        setSideView('search')
        setSearchFocus((n) => n + 1)
        return
      case 'prev-worktree':
      case 'next-worktree': {
        const cur = visible.findIndex((v) => sel && v.p.id === sel.projectId && v.wt.path === sel.path)
        const i = cycleIndex(cur, visible.length, action === 'next-worktree' ? 1 : -1)
        return goto(visible[i])
      }
      case 'new-shell':
        newInPane(layoutRef.current.focus, 'shell')
        return
      case 'group-files': {
        const t = activeTerm
        const groups = configRef.current?.groups ?? []
        const mine = !t ? groups : t.groupId ? groups.filter((g) => g.id === t.groupId) : groups.filter((g) => g.members.some((m) => m.projectId === t.projectId && m.worktreePath === t.worktreePath))
        if (mine.length === 1) return openGroupFiles(mine[0], layoutRef.current.focus)
        return setToast(mine.length === 0 ? (t ? 'This worktree is not in a group.' : 'No groups yet.') : 'Several groups match: use the group menu.')
      }
      case 'new-claude':
        newInPane(layoutRef.current.focus, 'claude')
        return
      case 'close-tab': {
        if (activeTerm) requestCloseTerm(activeTerm.id)
        return
      }
      case 'toggle-split':
        if (paneCount(layoutRef.current) > 1) return updateLayout((l) => closePane(l, l.focus))
        return splitPaneWith(layoutRef.current.focus, 'row')
      case 'split-down':
        return splitPaneWith(layoutRef.current.focus, 'col')
      case 'next-attention':
        return jumpAttention()
      case 'new-worktree':
        return setCreateFor(selProject ?? inView(c.projects, c.ui.activeSpace ?? null)[0] ?? null)
      case 'open-editor':
        if (selProject && selWt) void openEditor(selProject, selWt)
        return
      case 'open-diff':
        if (selProject && selWt) openDiff(selProject, selWt)
        return
      case 'open-review':
        if (sel) return setReview(sel)
        return setToast('Open a worktree first: review shows the changes of the focused worktree.')
      case 'toggle-sidebar': {
        const hidden = !c.ui.sidebarHidden
        const next = { ...c, ui: { ...c.ui, sidebarHidden: hidden } }
        configRef.current = next
        setConfig(next)
        void window.api.setSidebarHidden(hidden)
      }
    }
  }
  useEffect(() => {
    // Capture phase so shortcuts win over xterm, which otherwise swallows Cmd+key combos.
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-keyrec]')) return // recording a new shortcut in Settings
      const a = keyToAction(e, bindingsRef.current)
      if (!a) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) act.current(a)
    }
    window.addEventListener('keydown', onKey, true)
    const off = window.api.onAction((a) => act.current(a))
    return () => {
      window.removeEventListener('keydown', onKey, true)
      off()
    }
  }, [])

  bindingsRef.current = config?.settings.keybindings
  // Context chip: read the newest reply's token usage when the selection changes and when its status settles (no timer).
  // (A hook: must stay above the `!config` early return.)
  const themeId = config?.settings.appTheme
  useEffect(() => applyAppTheme(themeId ?? 'midnight'), [themeId])
  const usageKey = selProject && selWt ? `${selProject.id}\n${selWt.path}` : ''
  const usageStatus = sel ? snap.worktree[`${sel.projectId}::${sel.path}`] : undefined
  useEffect(() => {
    if (!usageKey) return setUsage(null)
    const [pid, path] = usageKey.split('\n')
    let live = true
    window.api.sessionUsage(pid, path).then((u) => live && setUsage(u), () => live && setUsage(null))
    return () => { live = false }
  }, [usageKey, usageStatus])

  return { act, themeId, usageKey, usageStatus }
}

export type M6 = M5 & ReturnType<typeof useShortcuts>
