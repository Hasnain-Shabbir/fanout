import { aggregate } from '@shared/statusRank'
import type { Project, PtyStatus } from '@shared/types'
import { BellOff, ChevronRight, Ellipsis, FileText, Folder, FolderOpen, GitBranch, GripVertical, History, Layers, MessagesSquare, PanelLeft, Pencil, Plus, RefreshCw, Search, Wrench, X } from 'lucide-react'
import { DRAG_MIME, Dot, keyOf, kindIcon } from '../../app/helpers'
import type { AppModel } from '../../app/model'
import { Ico, IconButton, Kbd, tintFor } from '../../components/ui/primitives'
import { summarizeGroup } from '../../lib/groupStatus'
import { sessionLabel, worktreeLabel } from '../../lib/names'
import { paneOfTerm } from '../../lib/panes'
import { timeAgo } from '../../lib/time'
import { groupKey, groupSections } from '../../lib/tree'
import { AccountBadge } from '../../components/ui/AccountBadge'
import { ActivityRail } from './ActivityRail'
import { SpaceStrip } from './SpaceStrip'
import { WorktreePanel } from './WorktreePanel'
import { GitBadges, ServerBadges, badgeSummary } from './Badges'
import { RunningStrip } from './RunningStrip'

export function Sidebar({ m }: { m: AppModel }) {
  const { view, viewProjects, accountOf, sideView, config, worktrees, gitStatus, servers, snap, terms, layout, sidebarW, setSidebarW, startSidebarResize, setCreateFor, setGroupsOpen, setSwitcher, sessions, sessionErr, sessionsOpen, wtClosed, setWtClosed, setDrag, layoutRef, showError, activeId, activeTerm, sel, refreshSessions, openTerminal, toggleSessions, resumeChat, openGroupFiles, requestCloseTerm, addProject, setCollapsed, selProject, renameSession, renameTerm, focusTerm, openGroup, endDrag, jumpAttention, wtStatus, projectStatus, needsCount, toggleSidebar, stop, popup, projectMenu, worktreeMenu, runningRows, stopRunning, cleanUpMissing } = m

  const renderProject = (p: Project, nested: boolean) => {
    const collapsed = !!config.ui.collapsed[p.id]
    const wts = worktrees[p.id] ?? []
    const ps = projectStatus(p)
    const tint = tintFor(p.id)
    return (
      <div key={p.id} className={`project ${nested ? 'nested' : ''}`}>
        <div className="project-row" data-project={p.name} onClick={() => setCollapsed(p.id, !collapsed, p)}>
          <span className="p-chip" style={{ background: tint.bg, color: tint.fg }}>
            <Ico as={collapsed ? Folder : FolderOpen} size={13} filled strokeWidth={2} />
          </span>
          <span className="project-name" title={p.repoPath}>{p.name}</span>
          <AccountBadge settings={config.settings} account={accountOf(p)} />
          {p.muted && <Ico as={BellOff} size={12} className="muted-ico" />}
          {collapsed && ps && <Dot status={ps} />}
          <span className="row-actions">
            <IconButton icon={Plus} title="New worktree" size={14} onClick={stop(() => setCreateFor(p))} />
            <IconButton icon={Ellipsis} title="Project actions" size={14} testid="project-more" onClick={(e) => popup(e, projectMenu(p))} />
          </span>
          <Ico as={ChevronRight} size={13} strokeWidth={2.4} className={`chev ${collapsed ? '' : 'open'}`} />
        </div>
        {!collapsed &&
          wts.map((wt) => {
            const wk = keyOf({ projectId: p.id, path: wt.path })
            const live = terms.filter((t) => t.projectId === p.id && t.worktreePath === wt.path)
            const active = !!sel && keyOf(sel) === wk
            const st = wtStatus(p, wt)
            const sessOpen = !!sessionsOpen[wk]
            const sessList = sessions[wk]
            const folded = !!wtClosed[wk]
            const g = gitStatus[p.id]?.[wt.path]
            return (
              <div key={wt.path} className="wt-block">
                <div
                  className={`wt-row ${active ? 'active' : ''} ${wt.prunable ? 'missing' : ''}`}
                  data-wt={wt.branch ?? wt.path}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_MIME, `wt:${wk}`)
                    e.dataTransfer.effectAllowed = 'move'
                    setDrag({ kind: 'wt', projectId: p.id, path: wt.path })
                  }}
                  onDragEnd={endDrag}
                  onClick={() => (wt.prunable ? cleanUpMissing(p, wt) : void openTerminal(p, wt, 'claude'))}
                  data-testid={wt.prunable ? 'wt-missing' : undefined}
                >
                  <Ico as={GitBranch} size={13} className="wt-ico" filled={active} />
                  <Ico as={GripVertical} size={13} className="wt-grip" filled />
                  <span className="wt-name" title={[worktreeLabel(p, wt), wt.path, badgeSummary(g, servers[p.id]?.[wt.path])].filter(Boolean).join('\n')}>
                    {worktreeLabel(p, wt)}
                    {wt.isMain && <em>main</em>}
                    {wt.prunable && <em className="missing" title="The folder was deleted, but git still lists this worktree. Click to clean up.">missing</em>}
                  </span>
                  <GitBadges g={g} />
                  <ServerBadges list={servers[p.id]?.[wt.path]} />
                  {st && st !== 'idle' ? <Dot status={st} /> : live.some((t) => !t.waiting) ? <Dot live /> : null}
                  <span className="row-actions">
                    <IconButton icon={Plus} title="New Claude session in this worktree" size={14} testid="wt-new-claude" onClick={stop(() => void openTerminal(p, wt, 'claude', true, { mode: 'new' }))} />
                    <IconButton icon={Ellipsis} title="More" size={14} testid="wt-more" onClick={(e) => popup(e, worktreeMenu(p, wt))} />
                  </span>
                  {live.length > 0 && (
                    <button type="button" className="chev-btn" title={folded ? 'Show open sessions' : 'Hide open sessions'} aria-label="Toggle open sessions" onClick={stop(() => setWtClosed((m) => ({ ...m, [wk]: !folded })))}>
                      <Ico as={ChevronRight} size={12} strokeWidth={2.4} className={`chev ${folded ? '' : 'open'}`} />
                    </button>
                  )}
                </div>
                <div className="kids">
                  {!folded &&
                    live.map((t) => {
                      const ts = snap.pty[t.id]
                      const shown = paneOfTerm(layout, t.id) !== undefined && layout.panes[paneOfTerm(layout, t.id)!].active === t.id
                      return (
                        <div
                          key={t.id}
                          className={`live-row ${t.id === activeId ? 'active' : shown ? 'shown' : ''} ${t.waiting ? 'waiting' : ''}`}
                          data-testid="live-session"
                          data-kind={t.kind}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(DRAG_MIME, t.id)
                            e.dataTransfer.effectAllowed = 'move'
                            setDrag({ kind: 'term', id: t.id })
                          }}
                          onDragEnd={endDrag}
                          onClick={() => focusTerm(t.id)}
                          onDoubleClick={() => renameTerm(t.id)}
                        >
                          <span className="live-ico"><Ico as={kindIcon(t.kind)} size={12} filled={t.id === activeId} /></span>
                          <span className="live-title">{t.title}</span>
                          {t.waiting ? <span className="dot waiting" title="Starts when you open it" /> : ts ? <Dot status={ts} shell={t.kind === 'shell'} /> : null}
                          <span className="row-actions">
                            <IconButton icon={X} title="Close session" size={12} onClick={stop(() => requestCloseTerm(t.id))} />
                          </span>
                        </div>
                      )
                    })}
                  <div className={`live-row hist ${sessOpen ? 'open' : ''} ${sessList && sessList.length === 0 ? 'zero' : ''}`} data-testid="sessions-toggle" data-wt={wt.branch ?? wt.path} onClick={() => toggleSessions(p, wt)}>
                    <span className="live-ico"><Ico as={History} size={12} /></span>
                    <span className="live-title">History{sessList && sessList.length > 0 ? <span className="hist-n">{sessList.length}</span> : null}</span>
                    <Ico as={ChevronRight} size={11} strokeWidth={2.4} className={`chev ${sessOpen ? 'open' : ''}`} />
                  </div>
                  {sessOpen && (
                    <div className="sess-panel" data-testid="sessions-panel">
                      <div className="sess-actions">
                        <button title="Start a new Claude session (claude)" onClick={() => void openTerminal(p, wt, 'claude', true, { mode: 'new' })}>New session</button>
                        <button title="Continue the most recent session (claude --continue)" onClick={() => void openTerminal(p, wt, 'claude', true, { mode: 'continue' })}>Continue last</button>
                        <IconButton icon={RefreshCw} title="Refresh sessions" size={12} onClick={() => void refreshSessions(p.id, wt.path)} />
                      </div>
                      {sessionErr[wk] && <div className="hint indent err-text">{sessionErr[wk]}</div>}
                      {!sessList && !sessionErr[wk] && <div className="hint indent">Loading…</div>}
                      {sessList && sessList.length === 0 && <div className="hint indent">No past sessions for this worktree.</div>}
                      {sessList?.map((m) => {
                        const label = sessionLabel(p, m.id, m.title)
                        return (
                          <div
                            key={m.id}
                            className={`sess-row ${m.unreadable ? 'unreadable' : ''}`}
                            data-session={m.id}
                            title={`${label}\nResume: claude --resume ${m.id}\nRight-click to rename`}
                            onClick={() => void openTerminal(p, wt, 'claude', true, { mode: 'resume', id: m.id }, label)}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              popup(e, [...(m.unreadable ? [] : [{ label: 'Open in chat', icon: MessagesSquare, testid: 'session-open-chat', onClick: () => void resumeChat(p, wt, m.id, label) }]), { label: 'Rename session…', icon: Pencil, testid: 'session-rename', onClick: () => renameSession(p, m.id, label) }])
                            }}
                          >
                            <span className="sess-title">{label}</span>
                            <span className="sess-meta">{m.unreadable ? '' : `${m.messageCount} msg · `}{timeAgo(m.updatedAt)}</span>
                            {!m.unreadable && (
                              <span className="row-actions">
                                <IconButton icon={MessagesSquare} title="Open in chat" size={12} testid="session-chat" onClick={stop(() => void resumeChat(p, wt, m.id, label))} />
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        {!collapsed && wts.length === 0 && <div className="hint indent">No worktrees listed.</div>}
      </div>
    )
  }

  const groups = view ? config.groups.filter((g) => g.members.some((mb) => viewProjects.some((p) => p.id === mb.projectId))) : config.groups

  return (
    <>
      {!config.ui.sidebarHidden && (
        <>
        <SpaceStrip m={m} />
        <ActivityRail m={m} />
        <aside className="sidebar" style={{ width: sidebarW }}>
          <div className="sb-resize" onMouseDown={startSidebarResize} onDoubleClick={() => { setSidebarW(264); try { localStorage.removeItem('wt.sidebarW') } catch { /* ignore */ } }} title="Drag to resize (double-click to reset)" />
          <div className="sb-top">
            <span className="grow" />
            <IconButton icon={PanelLeft} title="Hide sidebar (⌘B)" onClick={toggleSidebar} />
          </div>
          {sideView !== 'projects' ? <WorktreePanel m={m} /> : (
          <>
          <div className="sb-search">
            <button type="button" className="search-btn" data-testid="open-switcher" onClick={() => setSwitcher(true)}>
              <Ico as={Search} size={13} strokeWidth={2} />
              <span className="grow">Search worktrees</span>
              <Kbd>⌘P</Kbd>
            </button>
            <IconButton icon={Plus} title="New worktree (⌘N)" className="boxed" onClick={() => setCreateFor(selProject ?? viewProjects[0] ?? null)} disabled={viewProjects.length === 0} />
          </div>
          {needsCount > 0 && (
            <div className="sb-attn">
              <button type="button" data-testid="attention" onClick={jumpAttention}>
                <span className="dot needs-input" />
                <span className="grow">{needsCount} {needsCount === 1 ? 'needs' : 'need'} you</span>
                <Kbd>⌘J</Kbd>
              </button>
            </div>
          )}
          <div className="tree">
            {groups.length > 0 && (
              <div className="grp-section" data-testid="sb-groups">
                <div className="group-row grp-head"><span className="group-name">Feature groups</span></div>
                {groups.map((g) => {
                  const sum = summarizeGroup(g, terms.filter((t) => !t.waiting), snap.pty, gitStatus, (pid, path) => !!worktrees[pid]?.some((w) => w.path === path))
                  return (
                    <div
                      key={g.id}
                      className={`grp-card ${activeTerm?.groupId === g.id ? 'active' : ''}`}
                      data-testid={`sb-group-${g.name}`}
                      data-status={sum.overall ?? ''}
                      title={`${g.name}\n${sum.line}\nClick to open (running sessions are shown, not restarted)`}
                      onClick={() => void openGroup(g)}
                    >
                      <div className="grp-line1">
                        <Ico as={Layers} size={13} className="grp-ico" />
                        <span className="grp-name">{g.name}</span>
                        {sum.overall ? <Dot status={sum.overall} /> : null}
                        {sum.dirty > 0 && <span className="git"><span className="dirty" title={`${sum.dirty} changed file(s) across the members`}>±{sum.dirty}</span></span>}
                      </div>
                      <div className="grp-line2" data-testid={`sb-group-line-${g.name}`}>{sum.line}</div>
                      <span className="row-actions">
                        <IconButton icon={Ellipsis} title="Group actions" size={14} testid="sb-group-more" onClick={(e) => popup(e, [
                          { label: 'Open group', icon: Layers, onClick: () => void openGroup(g) },
                          { label: 'Manage groups…', icon: Wrench, onClick: () => setGroupsOpen(true) },
                          { label: 'Edit group files', icon: FileText, testid: 'sb-group-edit-files', onClick: () => openGroupFiles(g, layoutRef.current.focus) },
                          { label: 'Open the group folder', icon: FolderOpen, onClick: () => void window.api.groupOpen(g.id, 'finder').catch(showError) }
                        ])} />
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
            {config.projects.length === 0 && <div className="hint">No projects yet. Add a git repository to begin.</div>}
            {view && viewProjects.length === 0 && <div className="hint" data-testid="space-empty">No projects in this space yet. Right-click its logo to add some.</div>}
            {groupSections(viewProjects).map((s) => {
              if (s.group === null) return renderProject(s.projects[0], false)
              const gk = groupKey(s.group)
              const collapsed = !!config.ui.collapsed[gk]
              const gs = aggregate(s.projects.map(projectStatus).filter((x): x is PtyStatus => !!x))
              return (
                <div key={gk} className="group">
                  <div className="group-row" data-group={s.group} onClick={() => setCollapsed(gk, !collapsed)}>
                    <Ico as={ChevronRight} size={11} strokeWidth={2.6} className={`chev ${collapsed ? '' : 'open'}`} />
                    <span className="group-name">{s.group}</span>
                    {collapsed && gs && <Dot status={gs} />}
                  </div>
                  {!collapsed && s.projects.map((p) => renderProject(p, true))}
                </div>
              )
            })}
          </div>
          <RunningStrip rows={runningRows} onStop={stopRunning} />
          <div className="sidebar-foot">
            <button type="button" className="foot-btn" data-testid="add-project" title="Add project" aria-label="Add project" onClick={() => void addProject()}>
              <Ico as={Plus} size={13} strokeWidth={2.2} /> <span className="lbl">Add project</span>
            </button>
          </div>
          </>
          )}
        </aside>
        </>
      )}
    </>
  )
}
