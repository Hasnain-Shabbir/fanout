import type { Group, GroupMember, Project, Worktree } from '@shared/types'
import { FileText, FolderOpen, Layers, Sparkles } from 'lucide-react'
import { useEffect } from 'react'
import type { MenuItem } from '../../components/ui/primitives'
import type { PromptReq } from '../../features/groups/GroupPromptDialog'
import { MAX_PANES, activateTerm, addTab, collapseEmpty, computeLayout, focusPane, focusedTerm, neighborPane, newSwipe, paneOfTerm, ratioFromPointer, setRatio, splitPane, stepTab, swipeStep, tileGrid } from '../../lib/panes'
import type { Dir, Divider } from '../../lib/panes'
import type { Drag, Zone } from '../types'
import type { M4 } from './useProjectActions'

export function usePanesGroups(m: M4) {
  const { screenRef, screenOf, showScreenOf, config, setLayout, setToast, setGroupsOpen, setPromptFor, exits, setDrag, setDropHint, setResizing, termsRef, layoutRef, configRef, worktreesRef, snapRef, areaRef, showError, updateLayout, activeId, openTerminal, openChat, openGroupFiles, wtOf } = m

  // ---- panes ----

  // Two-finger horizontal swipe over a terminal moves focus to the pane on that side (like switching splits in iTerm2).
  // Capture phase so it runs before xterm; only clearly horizontal gestures are taken, vertical scrolling is untouched.
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    const swipe = newSwipe()
    const onWheel = (e: WheelEvent) => {
      if (!(e.target as Element | null)?.closest?.('.term')) return
      if (e.ctrlKey || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) {
        swipeStep(swipe, e, e.timeStamp) // keeps the gesture clock honest
        return
      }
      e.preventDefault()
      e.stopPropagation()
      const dir = swipeStep(swipe, e, e.timeStamp)
      if (!dir) return
      const l = layoutRef.current
      const to = neighborPane(computeLayout(l.tree).rects, l.focus, dir)
      if (to) updateLayout((cur) => focusPane(cur, to))
      else {
        // No pane on that side: swipe through the focused pane's tabs instead (single pane = switch session).
        const next = stepTab(layoutRef.current, dir === 'right' ? 'right' : 'left')
        if (next) updateLayout(() => next)
      }
    }
    area.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => area.removeEventListener('wheel', onWheel, { capture: true })
  }, [updateLayout, config !== null])

  const focusTerm = (id: string) => {
    const t = termsRef.current.find((x) => x.id === id)
    if (t) showScreenOf(t.projectId)
    updateLayout((l) => (focusedTerm(l) === id ? l : activateTerm(l, id)))
  }

  /** Context for "new tab here": the pane's own active terminal, else whatever is current. */
  const contextOf = (paneId: string) => {
    const l = layoutRef.current
    const id = l.panes[paneId]?.active ?? l.panes[paneId]?.tabs[0] ?? focusedTerm(l)
    const t = termsRef.current.find((x) => x.id === id)
    return t ? wtOf(t) : undefined
  }
  const newInPane = (paneId: string, kind: 'claude' | 'shell') => {
    const c = contextOf(paneId)
    if (!c) return setToast('Click a worktree in the sidebar first.')
    updateLayout((l) => focusPane(l, paneId))
    void openTerminal(c.p, c.wt, kind, true, kind === 'claude' ? { mode: 'new' } : undefined, undefined, paneId)
  }
  const newChatInPane = (paneId: string) => {
    const c = contextOf(paneId)
    if (!c) return setToast('Click a worktree in the sidebar first.')
    updateLayout((l) => focusPane(l, paneId))
    void openChat(c.p, c.wt, paneId)
  }
  /** Split a pane and start a fresh Claude session of the same worktree in the new half. */
  const splitPaneWith = (paneId: string, dir: Dir) => {
    const r = splitPane(layoutRef.current, paneId, dir)
    if (!r) return setToast(`At most ${MAX_PANES} panes.`)
    const c = contextOf(paneId)
    layoutRef.current = r.layout
    setLayout(r.layout)
    if (c) void openTerminal(c.p, c.wt, 'claude', true, { mode: 'new' }, undefined, r.paneId)
  }
  /** "Beside" on a worktree row: that worktree's Claude in a new pane to the right of the focused one. */
  /**
   * Open a group: one Claude per member, each in its own pane, started with the group folder and a role pointer (main builds the
   * arguments from config). A member that already has a live group session is shown instead of started twice.
   */
  const openGroup = async (g: Group) => {
    const c = configRef.current
    const resolved = g.members.map((m) => {
      const p = c?.projects.find((x) => x.id === m.projectId)
      const wt = worktreesRef.current[m.projectId]?.find((w) => w.path === m.worktreePath)
      return p && wt ? { m, p, wt } : null
    })
    const found = resolved.filter((x): x is NonNullable<typeof x> => !!x)
    if (found.length === 0) return setToast('None of this group’s worktrees exist any more. Edit the group.')
    if (found.length < g.members.length) setToast(`${g.members.length - found.length} worktree(s) of this group no longer exist; opening the rest.`)
    // One screen belongs to one space: open the members of this one, or of the first member's.
    const first = found.find((r) => screenOf(r.p.id) === screenRef.current) ?? found[0]
    showScreenOf(first.p.id)
    const ok = found.filter((r) => screenOf(r.p.id) === screenRef.current)
    if (ok.length < found.length) setToast(`${found.length - ok.length} member(s) of this group are in another space: switch to it and open the group there.`)
    let pane: string | undefined
    for (const [i, r] of ok.entries()) {
      const live = termsRef.current.find((t) => t.groupId === g.id && t.projectId === r.p.id && t.worktreePath === r.wt.path && t.kind === 'claude' && exits[t.id] === undefined)
      if (live) {
        updateLayout((l) => (paneOfTerm(l, live.id) ? activateTerm(l, live.id) : addTab(l, live.id)))
        pane = paneOfTerm(layoutRef.current, live.id) ?? pane
        continue
      }
      let target: string | undefined
      if (i > 0 && pane) {
        const sp = splitPane(layoutRef.current, pane, 'row')
        if (!sp) {
          setToast(`At most ${MAX_PANES} panes.`)
          break
        }
        layoutRef.current = sp.layout
        setLayout(sp.layout)
        target = sp.paneId
      }
      const id = await openTerminal(r.p, r.wt, 'claude', true, { mode: 'new' }, undefined, target, { id: g.id, title: r.m.role })
      if (id) pane = paneOfTerm(layoutRef.current, id) ?? target ?? pane
      else if (target) updateLayout((l) => collapseEmpty(l))
    }
    if (ok.length > 2) updateLayout(tileGrid)
  }

  /** Build the text for a handoff button (in main, from the group's config) and show it for review. Nothing is typed until the user confirms. */
  const askGroupPrompt = async (g: Group, me: GroupMember, action: PromptReq['action'], to?: GroupMember) => {
    try {
      const r = await window.api.groupPrompt(g.id, action, me.worktreePath, to?.worktreePath)
      const live = termsRef.current.filter((t) => t.groupId === g.id && t.projectId === r.target.projectId && t.worktreePath === r.target.worktreePath && t.kind === 'claude' && !t.waiting && exits[t.id] === undefined)
      const pick = live.find((t) => t.id === activeId) ?? live[live.length - 1]
      setPromptFor({ group: g, action, text: r.text, role: r.target.role, termId: pick?.id ?? null })
    } catch (e) {
      showError(e)
    }
  }
  const groupMenu = (g: Group, me: GroupMember): MenuItem[] => [
    { label: 'Build the brief', icon: FileText, hint: 'this session', testid: 'gp-brief', onClick: () => void askGroupPrompt(g, me, 'brief') },
    { label: 'Record what I implemented', icon: FileText, hint: 'this session', testid: 'gp-implemented', onClick: () => void askGroupPrompt(g, me, 'implemented') },
    { label: 'Record the API contract', icon: FileText, hint: 'this session', testid: 'gp-contract', onClick: () => void askGroupPrompt(g, me, 'contract') },
    { label: 'Record a decision (ADR)', icon: FileText, hint: 'this session', testid: 'gp-decision', onClick: () => void askGroupPrompt(g, me, 'decision') },
    { sep: true },
    ...g.members.filter((m) => m !== me).flatMap((m): MenuItem[] => [
      { label: `Tell ${m.role}…`, icon: Sparkles, testid: `gp-tell-${m.role}`, onClick: () => void askGroupPrompt(g, me, 'tell', m) },
      { label: `Hand off to ${m.role}…`, icon: Sparkles, testid: `gp-handoff-${m.role}`, onClick: () => void askGroupPrompt(g, me, 'handoff', m) }
    ]),
    { sep: true },
    { label: 'Edit group files', icon: FileText, testid: 'group-edit-files', onClick: () => openGroupFiles(g, layoutRef.current.focus) },
    { label: 'Open the group folder', icon: FolderOpen, onClick: () => void window.api.groupOpen(g.id, 'finder').catch(showError) },
    { label: 'Manage groups…', icon: Layers, onClick: () => setGroupsOpen(true) }
  ]

  const splitWithWorktree = async (p: Project, wt: Worktree) => {
    showScreenOf(p.id)
    const r = splitPane(layoutRef.current, layoutRef.current.focus, 'row')
    if (!r) return setToast(`At most ${MAX_PANES} panes.`)
    layoutRef.current = r.layout
    setLayout(r.layout)
    const id = await openTerminal(p, wt, 'claude', false, undefined, undefined, r.paneId)
    if (id) updateLayout((l) => collapseEmpty(addTab(l, id, r.paneId)))
    else updateLayout((l) => collapseEmpty(l))
  }

  const dropOn = async (paneId: string, zone: Zone, d: Drag) => {
    // Something from another space cannot join this screen: go to its own instead.
    const owner = d.kind === 'term' ? termsRef.current.find((t) => t.id === d.id)?.projectId : d.projectId
    if (owner && screenOf(owner) !== screenRef.current) {
      if (d.kind === 'term') return focusTerm(d.id)
      const p = configRef.current?.projects.find((x) => x.id === d.projectId)
      const wt = worktreesRef.current[d.projectId]?.find((w) => w.path === d.path)
      if (p && wt) await openTerminal(p, wt, 'claude')
      return
    }
    let target = paneId
    if (zone !== 'center') {
      const r = splitPane(layoutRef.current, paneId, zone === 'left' || zone === 'right' ? 'row' : 'col', zone === 'left' || zone === 'top')
      if (!r) return setToast(`At most ${MAX_PANES} panes.`)
      layoutRef.current = r.layout
      setLayout(r.layout)
      target = r.paneId
    }
    if (d.kind === 'term') {
      updateLayout((l) => collapseEmpty(addTab(l, d.id, target)))
      return
    }
    const p = configRef.current?.projects.find((x) => x.id === d.projectId)
    const wt = worktreesRef.current[d.projectId]?.find((w) => w.path === d.path)
    if (!p || !wt) return
    const id = await openTerminal(p, wt, 'claude', false, undefined, undefined, target)
    updateLayout((l) => collapseEmpty(id ? addTab(l, id, target) : l))
  }
  const zoneAt = (e: React.DragEvent<HTMLElement>): Zone => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const nx = Math.min(x, 1 - x)
    const ny = Math.min(y, 1 - y)
    if (Math.min(nx, ny) > 0.24) return 'center'
    return nx < ny ? (x < 0.5 ? 'left' : 'right') : y < 0.5 ? 'top' : 'bottom'
  }
  const endDrag = () => {
    setDrag(null)
    setDropHint(null)
  }

  const startResize = (e: React.MouseEvent, d: Divider) => {
    e.preventDefault()
    const area = areaRef.current
    if (!area) return
    setResizing(true)
    document.body.style.cursor = d.dir === 'row' ? 'col-resize' : 'row-resize'
    const move = (ev: MouseEvent) => {
      const r = area.getBoundingClientRect()
      const ratio = ratioFromPointer(d, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height)
      updateLayout((l) => setRatio(l, d.id, ratio))
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.cursor = ''
      setResizing(false)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  /** ⌘J / the "needs you" line: jump to the next terminal that is waiting for you. */
  const jumpAttention = () => {
    const waiting = termsRef.current.filter((t) => snapRef.current.pty[t.id] === 'needs-input')
    if (!waiting.length) return
    const i = waiting.findIndex((t) => t.id === focusedTerm(layoutRef.current))
    focusTerm(waiting[(i + 1) % waiting.length].id)
  }

  return { focusTerm, contextOf, newInPane, newChatInPane, splitPaneWith, openGroup, askGroupPrompt, groupMenu, splitWithWorktree, dropOn, zoneAt, endDrag, startResize, jumpAttention }
}

export type M5 = M4 & ReturnType<typeof usePanesGroups>
