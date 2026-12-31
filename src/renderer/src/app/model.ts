import { aggregate } from '@shared/statusRank'
import type { Config, Project, PtyStatus, Worktree } from '@shared/types'
import { Bell, BellOff, BookOpenText, Code, Columns2, CopyPlus, ExternalLink, GitCompare, Globe, ListChecks, Pencil, Plus, RefreshCw, Sparkles, Square, SquareTerminal, Tags, Trash2, Webhook, Wrench, MessagesSquare, Boxes } from 'lucide-react'
import { menuAt } from '../components/ui/primitives'
import type { MenuItem } from '../components/ui/primitives'
import type { RunningRow } from '../features/sidebar/RunningStrip'
import { confirmPrune } from '../features/worktrees/prune'
import { MODEL_ALIASES, modelLabel } from '@shared/models'
import { sessionLabel, worktreeLabel } from '../lib/names'
import { timeAgo } from '../lib/time'
import { accountName, inView, spaceOf } from '@shared/spaces'
import { computeLayout, leaves, paneOfTerm } from '../lib/panes'
import { keyOf } from './helpers'
import type { M6 } from './hooks/useShortcuts'

/** Values derived from the hook state once the config is loaded (plain function: no hooks, safe after the early return). */
export function buildModel(m: Omit<M6, 'config'> & { config: Config }) {
  const { applySpaces, config, worktrees, gitStatus, servers, snap, layout, setCreateFor, setRemoveFor, setGroupFor, setSetupFor, setSwitcher, setHooksFor, setMenu, setToast, showError, refreshGit, refreshProject, openTerminal, openChat, resumeChat, openDiff, openReply, removeProject, toggleMute, openEditor, openProjectEditor, selProject, selWt, renameProject, renameWorktree, splitWithWorktree, act } = m

  const wtStatus = (p: Project, wt: Worktree) => snap.worktree[keyOf({ projectId: p.id, path: wt.path })]
  const projectStatus = (p: Project) => aggregate((worktrees[p.id] ?? []).map((w) => wtStatus(p, w)).filter((s): s is PtyStatus => !!s))
  const closeSwitcher = () => {
    setSwitcher(false)
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.term[data-visible="true"][data-focused="true"] textarea')?.focus())
  }
  const needsCount = Object.values(snap.pty).filter((s) => s === 'needs-input').length
  const toggleSidebar = () => act.current('toggle-sidebar')
  const stop = (f: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation()
    f()
  }
  const popup = (e: React.MouseEvent<HTMLElement>, items: MenuItem[]) => {
    e.stopPropagation()
    setMenu(menuAt(e, items))
  }
  /** The chat view's history button. The position is taken before the listing: the event is gone after it. */
  const pastChats = async (e: React.MouseEvent<HTMLElement>, projectId: string, path: string, paneId?: string) => {
    const p = config.projects.find((x) => x.id === projectId)
    const wt = worktrees[projectId]?.find((w) => w.path === path)
    if (!p || !wt) return
    const at = menuAt(e, [])
    try {
      const list = (await window.api.listSessions(p.id, wt.path)).filter((s) => !s.unreadable).slice(0, 15)
      const items = list.map((s): MenuItem => {
        const label = sessionLabel(p, s.id, s.title)
        return { label, hint: timeAgo(s.updatedAt), testid: 'chat-past', onClick: () => void resumeChat(p, wt, s.id, label, paneId) }
      })
      setMenu({ ...at, items: items.length ? items : [{ label: 'No past chats in this worktree' }] })
    } catch (err) {
      showError(err)
    }
  }

  const moveTo = (p: Project, spaceId: string | null) => void window.api.assignSpace(p.id, spaceId).then(applySpaces).catch(showError)
  const spaceItems = (p: Project): MenuItem[] => {
    if (config.spaces.length === 0) return []
    return [
      { sep: true },
      ...config.spaces.filter((s) => s.id !== p.spaceId).map((s): MenuItem => ({ label: `Move to space: ${s.name}`, icon: Boxes, testid: `project-space-${s.name}`, onClick: () => moveTo(p, s.id) })),
      ...(p.spaceId ? [{ label: 'Take out of its space', icon: Boxes, testid: 'project-space-none', onClick: () => moveTo(p, null) } as MenuItem] : [])
    ]
  }

  const projectMenu = (p: Project): MenuItem[] => [
    { label: 'Open all worktrees in VS Code', icon: Code, onClick: () => void openProjectEditor(p), testid: 'project-open-vscode' },
    { label: 'New worktree…', icon: Plus, onClick: () => setCreateFor(p) },
    { label: 'Rename project…', icon: Pencil, onClick: () => renameProject(p), testid: 'project-rename' },
    { label: 'Refresh', icon: RefreshCw, onClick: () => void refreshProject(p) },
    { sep: true },
    { label: p.muted ? 'Unmute notifications' : 'Mute notifications', icon: p.muted ? BellOff : Bell, on: !!p.muted, onClick: () => void toggleMute(p), testid: 'project-mute' },
    { label: p.group ? `Group: ${p.group}` : 'Set group…', icon: Tags, onClick: () => setGroupFor(p) },
    { label: 'Project settings…', icon: Wrench, onClick: () => setSetupFor(p), testid: 'project-settings', hint: p.postCreateCommand ? 'post-create set' : undefined },
    { label: 'Status hooks…', icon: Webhook, onClick: () => setHooksFor(p), testid: 'project-hooks' },
    ...spaceItems(p),
    { sep: true },
    { label: 'Remove project', icon: Trash2, danger: true, onClick: () => void removeProject(p) }
  ]
  const cleanUpMissing = (p: Project, wt: Worktree) => {
    if (confirmPrune(wt.path)) void window.api.pruneWorktrees(p.id).then(() => refreshProject(p)).catch(showError)
  }

  const copyLocal = (p: Project, wt: Worktree) =>
    void window.api
      .copyLocalFiles(p.id, wt.path)
      .then(({ count, truncated }) => {
        setToast(count ? `Copied ${count} file(s) from the main checkout${truncated ? ' (stopped at the size limit)' : ''}` : 'Nothing to copy: this worktree already has them')
        return refreshGit(p.id)
      })
      .catch(showError)

  const worktreeMenu = (p: Project, wt: Worktree): MenuItem[] => [
    { label: 'New Claude session', icon: Sparkles, hint: p.model ? modelLabel(p.model) : undefined, onClick: () => void openTerminal(p, wt, 'claude', true, { mode: 'new' }) },
    ...MODEL_ALIASES.filter((m) => m !== p.model).map((m): MenuItem => ({ label: `New session with ${modelLabel(m)}`, icon: Sparkles, testid: `wt-new-${m}`, onClick: () => void openTerminal(p, wt, 'claude', true, { mode: 'new' }, undefined, undefined, undefined, m) })),
    { label: 'New shell', icon: SquareTerminal, onClick: () => void openTerminal(p, wt, 'shell', true) },
    { label: 'Open beside current', icon: Columns2, testid: 'wt-split', onClick: () => void splitWithWorktree(p, wt) },
    { label: 'Rename…', icon: Pencil, testid: 'wt-rename', onClick: () => renameWorktree(p, wt) },
    ...(servers[p.id]?.[wt.path] ?? []).flatMap((s): MenuItem[] => [
      { label: `Open :${s.port} in browser`, icon: Globe, hint: s.command, testid: `server-open-${s.port}`, onClick: () => void window.api.serverOpen(p.id, wt.path, s.port).catch(showError) },
      { label: `Stop ${s.command} (:${s.port})`, icon: Square, danger: true, testid: `server-stop-${s.port}`, onClick: () => { if (window.confirm(`Stop ${s.command} (pid ${s.pid}) listening on :${s.port}?`)) void window.api.serverStop(p.id, wt.path, s.pid).then(() => refreshGit(p.id)).catch(showError) } }
    ]),
    { sep: true },
    { label: 'View changes', icon: GitCompare, hint: '⇧⌘D', testid: 'wt-diff', onClick: () => openDiff(p, wt) },
    { label: 'Review changes', icon: ListChecks, hint: '⇧⌘R', testid: 'wt-review', onClick: () => m.setReview({ projectId: p.id, path: wt.path }) },
    { label: 'New chat', icon: MessagesSquare, testid: 'wt-chat', onClick: () => void openChat(p, wt) },
    { label: 'Read latest reply', icon: BookOpenText, testid: 'wt-reply', onClick: () => openReply(p, wt) },
    { label: 'Open in VS Code', icon: Code, hint: '⇧⌘O', onClick: () => void openEditor(p, wt) },
    { label: 'Reveal in Finder', icon: ExternalLink, onClick: () => void window.api.reveal(p.id, wt.path).catch(showError) },
    ...(wt.isMain ? [] : [{ label: 'Copy local files from main', icon: CopyPlus, testid: 'wt-copy-local', onClick: () => copyLocal(p, wt) } as MenuItem]),
    ...(wt.isMain ? [] : [{ sep: true } as MenuItem, { label: 'Remove worktree…', icon: Trash2, danger: true, testid: 'wt-remove', onClick: () => setRemoveFor({ p, wt }) } as MenuItem])
  ]

  const selGit = selProject && selWt ? gitStatus[selProject.id]?.[selWt.path] : undefined
  const selStatus = selProject && selWt ? wtStatus(selProject, selWt) : undefined
  const { rects, dividers } = computeLayout(layout.tree)
  const paneIds = leaves(layout.tree)
  const multi = paneIds.length > 1
  const serverCount = Object.values(servers).reduce((n, byWt) => n + Object.values(byWt).reduce((m, l) => m + l.length, 0), 0)
  const view = config.ui.activeSpace ?? null
  const viewProjects = inView(config.projects, view)
  const accountOf = (p: Project) => accountName(config.spaces, p)
  const spaceOfProject = (projectId: string) => spaceOf(config.spaces, config.projects.find((p) => p.id === projectId))
  const runningRows: RunningRow[] = viewProjects.flatMap((p) =>
    Object.entries(servers[p.id] ?? {}).flatMap(([path, list]) => {
      const wt = worktrees[p.id]?.find((w) => w.path === path)
      return list.map((server) => ({ projectId: p.id, path, label: `${p.name} / ${wt ? worktreeLabel(p, wt) : path.split('/').pop() || path}`, server }))
    })
  )
  const stopRunning = (r: RunningRow) => {
    if (window.confirm(`Stop ${r.server.command} (pid ${r.server.pid}) listening on :${r.server.port}?`)) void window.api.serverStop(r.projectId, r.path, r.server.pid).then(() => refreshGit(r.projectId)).catch(showError)
  }
  const termPane = (id: string) => paneOfTerm(layout, id)

  return { view, viewProjects, accountOf, spaceOfProject, cleanUpMissing, wtStatus, projectStatus, closeSwitcher, needsCount, toggleSidebar, stop, popup, projectMenu, worktreeMenu, pastChats, selGit, selStatus, rects, dividers, paneIds, multi, serverCount, runningRows, stopRunning, termPane }
}

export type AppModel = Omit<M6, 'config'> & { config: Config } & ReturnType<typeof buildModel>
