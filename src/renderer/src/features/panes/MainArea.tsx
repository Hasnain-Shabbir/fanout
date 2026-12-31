import { ChevronRight, Code, Equal, FolderGit2, FolderTree, Layers, LayoutGrid, MessagesSquare, PanelLeft, Sparkles, SquareTerminal, X } from 'lucide-react'
import { DRAG_MIME, Dot, STATUS_LABEL, body, frame, pct } from '../../app/helpers'
import type { AppModel } from '../../app/model'
import type { Term } from '../../app/types'
import fanoutMark from '../../assets/brand/symbol-accent.svg'
import { AccountBadge } from '../../components/ui/AccountBadge'
import { Ico, IconButton, tintAt } from '../../components/ui/primitives'
import { fmtTok } from '../../lib/format'
import { closePane, collapseEmpty, equalize, focusPane, moveTab, tileGrid } from '../../lib/panes'
import { ChatView } from '../chat/ChatView'
import { ChangesView } from '../diff/ChangesView'
import { FilesView } from '../files/FilesView'
import { LimitBanner, LimitMeters } from '../limits/Limits'
import { useLimits } from '../limits/useLimits'
import { GroupFilesView } from '../groups/GroupFilesView'
import { ReplyView } from '../reply/ReplyView'
import { TerminalView } from '../terminal/TerminalView'
import { PaneHead } from './PaneHead'

export function MainArea({ m }: { m: AppModel }) {
  const { startErrors, startWaiting, accountOf, spaceOfProject, config, servers, snap, terms, layout, setToast, setSettingsOpen, tools, toolsDismissed, setToolsDismissed, exits, setWorkspaceOpen, setContextFor, usage, drag, setDrag, dropHint, setDropHint, resizing, areaRef, showError, updateLayout, activeId, recheckTools, respawn, openDiff, openReply, openFiles, filesReveal, diffRequest, setSideView, setActiveFile, setSaveTick, revealInTree, openFileAt, dirtyGfiles, closeTerm, requestCloseTerm, saveEditorSettings, openEditor, openProjectEditor, selProject, activeTerm, activeGroup, activeMember, selWt, termById, wtLabel, renameTerm, focusTerm, contextOf, newInPane, newChatInPane, chatToTerminal, setChatSession, pastChats, setChatStatus, refreshGit, splitPaneWith, groupMenu, dropOn, zoneAt, endDrag, startResize, toggleSidebar, popup, selGit, selStatus, rects, dividers, paneIds, multi, termPane } = m

  const limits = useLimits(selProject ? (activeTerm ? activeTerm.account : accountOf(selProject)) ?? '' : undefined, showError)
  const space = selProject && spaceOfProject(selProject.id)
  const spaceStyle = space && { borderTop: `2px solid ${tintAt(space.color).fg}` }

  return (
      <main className="main">
        <LimitBanner limits={limits} stopping={config.settings.stopAtLimit} />
        <div className="topbar">
          <div className="drag-fill" />
          {config.ui.sidebarHidden && <IconButton icon={PanelLeft} title="Show sidebar (⌘B)" onClick={toggleSidebar} />}
          {selProject && selWt ? (
            <div className="crumb" data-testid="crumb">
              <Ico as={FolderGit2} size={14} />
              <b>{selProject.name}</b>
              <Ico as={ChevronRight} size={12} className="crumb-sep" />
              <span>{selWt.branch ?? 'detached'}</span>
              {selStatus && <Dot status={selStatus} />}
            </div>
          ) : (
            <div className="crumb dim">No worktree selected</div>
          )}
          {activeGroup && activeMember && (
            <button type="button" className="code-btn group-btn" data-testid="group-menu" title="Group actions: build the brief, record what you implemented, tell or hand off to the other side" onClick={(e) => popup(e, groupMenu(activeGroup, activeMember))}>
              <Ico as={Layers} size={14} /> {activeGroup.name} · {activeMember.role} <Ico as={ChevronRight} size={11} strokeWidth={2.4} className="chev down" />
            </button>
          )}
          <div className="spacer" />
          {multi && (
            <>
              <IconButton icon={LayoutGrid} title="Tile all panes as an even grid" testid="tile-grid" onClick={() => updateLayout(tileGrid)} />
              <IconButton icon={Equal} title="Give every pane the same size" testid="equalize" onClick={() => updateLayout(equalize)} />
              <span className="sep" />
            </>
          )}
          <button
            type="button"
            className="code-btn"
            data-testid="vscode-menu"
            disabled={!selProject}
            title="Open in VS Code"
            onClick={(e) =>
              selProject &&
              selWt &&
              popup(e, [
                { label: 'Open this worktree', icon: Code, hint: '⇧⌘O', testid: 'vscode-worktree', onClick: () => void openEditor(selProject, selWt) },
                { label: 'Open whole project (all worktrees)', icon: FolderTree, testid: 'vscode-project', onClick: () => void openProjectEditor(selProject) },
                { sep: true },
                { label: 'Pick worktrees for a workspace…', icon: LayoutGrid, onClick: () => setWorkspaceOpen(true) }
              ])
            }
          >
            <Ico as={Code} size={14} /> VS Code <Ico as={ChevronRight} size={11} strokeWidth={2.4} className="chev down" />
          </button>
        </div>
        {tools?.filter((t) => !t.found && !toolsDismissed[t.id]).map((t) => (
          <div key={t.id} className="banner" data-testid="tool-banner" data-tool={t.id}>
            <span><b>{t.label} not found.</b> {t.advice}</span>
            <button onClick={() => setSettingsOpen(true)}>Settings</button>
            <button onClick={() => void recheckTools()}>Recheck</button>
            <IconButton icon={X} title="Dismiss" size={13} onClick={() => setToolsDismissed((d) => ({ ...d, [t.id]: true }))} />
          </div>
        ))}
        <div className={`termarea ${multi ? 'split' : ''} ${resizing ? 'resizing' : ''}`} data-split={multi} data-panes={paneIds.length} ref={areaRef}>
          {paneIds.map((pid) => {
            const pane = layout.panes[pid]
            const tabs = pane.tabs.map(termById).filter((t): t is Term => !!t)
            const mixed = new Set(tabs.map((t) => `${t.projectId}::${t.worktreePath}`)).size > 1
            return (
              <div key={pid} className="pane" style={frame(rects[pid])}>
                <PaneHead
                  paneId={pid}
                  tabs={tabs}
                  activeId={pane.active}
                  focused={layout.focus === pid}
                  multi={multi}
                  mixed={mixed}
                  snap={snap}
                  exits={exits}
                  wtLabel={wtLabel}
                  spaceColor={(t) => { const s = spaceOfProject(t.projectId); return s && tintAt(s.color).fg }}
                  onActivate={focusTerm}
                  settings={config.settings}
                  onClose={requestCloseTerm}
                  onRename={renameTerm}
                  onNew={(k) => newInPane(pid, k)}
                  onChat={() => newChatInPane(pid)}
                  onDiff={() => { const c = contextOf(pid); if (c) openDiff(c.p, c.wt, pid); else setToast('Click a worktree in the sidebar first.') }}
                  onReview={() => { const c = contextOf(pid); if (c) m.setReview({ projectId: c.p.id, path: c.wt.path }); else setToast('Click a worktree in the sidebar first.') }}
                  onReply={() => { const c = contextOf(pid); if (c) openReply(c.p, c.wt, pid); else setToast('Click a worktree in the sidebar first.') }}
                  onFiles={() => { const c = contextOf(pid); if (!c) return setToast('Click a worktree in the sidebar first.'); setSideView('explorer'); openFiles(c.p, c.wt, pid) }}
                  onSplit={(dir) => splitPaneWith(pid, dir)}
                  onClosePane={() => updateLayout((l) => closePane(l, pid))}
                  onFocus={() => updateLayout((l) => focusPane(l, pid))}
                  onDragTab={(id) => setDrag({ kind: 'term', id })}
                  onDragEnd={endDrag}
                  onMoveTab={(id, index) => { endDrag(); updateLayout((l) => collapseEmpty(moveTab(l, id, pid, index))) }}
                  popup={popup}
                />
                {tabs.length === 0 && (
                  <div className="pane-empty" data-testid="pane-empty">
                    <img src={fanoutMark} alt="" width={34} className="pane-empty-mark" />
                    <span>{config.projects.length === 0 ? 'Add a project, then click a worktree to start Claude.' : 'Click a worktree, or drop a tab or worktree here.'}</span>
                    <span className="row">
                      <button type="button" onClick={() => newInPane(pid, 'claude')}><Ico as={Sparkles} size={13} /> New Claude session</button>
                      <button type="button" data-testid="empty-chat" onClick={() => newChatInPane(pid)}><Ico as={MessagesSquare} size={13} /> New chat</button>
                      <button type="button" onClick={() => newInPane(pid, 'shell')}><Ico as={SquareTerminal} size={13} /> New shell</button>
                    </span>
                  </div>
                )}
              </div>
            )
          })}
          {terms.map((t) => {
            const pid = termPane(t.id)
            const visible = !!pid && layout.panes[pid].active === t.id
            if (t.waiting) return null
            if (t.kind === 'gfiles' && t.groupId)
              return <GroupFilesView key={t.id} groupId={t.groupId} visible={visible} rect={pid ? body(rects[pid]) : {}} onFocusPane={() => focusTerm(t.id)} onError={showError} onDirtyChange={(d) => { if (d) dirtyGfiles.current.add(t.id); else dirtyGfiles.current.delete(t.id) }} />
            if (t.kind === 'chat')
              return (
                <ChatView
                  key={t.id}
                  chatId={t.id}
                  past={t.past}
                  sessionId={t.sessionId}
                  onSession={(sessionId) => setChatSession(t.id, sessionId)}
                  onHistory={(e) => void pastChats(e, t.projectId, t.worktreePath, pid ?? undefined)}
                  account={<AccountBadge settings={config.settings} account={t.account} />}
                  visible={visible}
                  focused={t.id === activeId}
                  rect={pid ? body(rects[pid]) : {}}
                  onFocusPane={() => focusTerm(t.id)}
                  onError={showError}
                  onStatus={(status) => setChatStatus((s) => (s[t.id] === status ? s : { ...s, [t.id]: status }))}
                  onTurnEnd={() => void refreshGit(t.projectId)}
                  onContinueInTerminal={(sessionId) => void chatToTerminal(t, sessionId)}
                />
              )
            if (t.kind === 'files')
              return <FilesView key={t.id} wordWrap={config.settings.editorWordWrap} autoSave={config.settings.editorAutoSave} onEditorSettings={(patch) => void saveEditorSettings(patch)} projectId={t.projectId} worktreePath={t.worktreePath} visible={visible} rect={pid ? body(rects[pid]) : {}} onFocusPane={() => focusTerm(t.id)} onError={showError} reveal={filesReveal[t.id]} onActive={(path) => setActiveFile((a) => (a[t.id] === path ? a : { ...a, [t.id]: path }))} onSaved={() => setSaveTick((n) => n + 1)} onDirtyChange={(d) => { if (d) dirtyGfiles.current.add(t.id); else dirtyGfiles.current.delete(t.id) }} />
            if (t.kind === 'reply')
              return (
                <ReplyView
                  key={t.id}
                  projectId={t.projectId}
                  worktreePath={t.worktreePath}
                  visible={visible}
                  rect={pid ? body(rects[pid]) : {}}
                  onFocusPane={() => focusTerm(t.id)}
                  onError={showError}
                />
              )
            if (t.kind === 'diff')
              return (
                <ChangesView
                  key={t.id}
                  projectId={t.projectId}
                  worktreePath={t.worktreePath}
                  visible={visible}
                  rect={pid ? body(rects[pid]) : {}}
                  onFocusPane={() => focusTerm(t.id)}
                  onError={showError}
                  request={diffRequest[t.id]}
                  onReveal={(path) => revealInTree(t.id, t.projectId, t.worktreePath, path)}
                  fontFamily={config.settings.fontFamily}
                  fontSize={Math.max(11, config.settings.fontSize - 1)}
                />
              )
            return (
              <TerminalView
                key={t.id}
                ptyId={t.id}
                projectId={t.projectId}
                worktreePath={t.worktreePath}
                onError={showError}
                onOpenLink={(ref, external) => {
                  if (external === (config.settings.fileLinks === 'fanout')) return void window.api.openLink(t.projectId, t.worktreePath, ref).catch(showError)
                  window.api.resolveLink(t.projectId, t.worktreePath, ref.path).then((rel) => openFileAt(t.projectId, t.worktreePath, rel, ref.line, { besideOf: t.id }), showError)
                }}
                visible={visible}
                rect={pid ? body(rects[pid]) : {}}
                layoutKey={`${pid}:${paneIds.length}`}
                focused={t.id === activeId}
                onFocusPane={() => focusTerm(t.id)}
                scrollback={config.settings.scrollback}
                fontSize={config.settings.fontSize}
                cursorBlink={config.settings.cursorBlink}
                copyClean={config.settings.copyClean}
                fontFamily={config.settings.fontFamily}
                lineHeightPct={config.settings.lineHeightPct}
                letterSpacing={config.settings.letterSpacing}
                terminalTheme={config.settings.terminalTheme}
                appTheme={config.settings.appTheme}
                readingWidthCols={config.settings.readingWidthCols}
                minimumContrastRatio={config.settings.minimumContrastRatio}
                promptEdit={t.kind === 'claude'}
                terminalKeys={config.settings.terminalKeys}
              />
            )
          })}
          {paneIds.map((pid) => {
            const t = termById(layout.panes[pid].active ?? '')
            if (!t || t.kind !== 'claude' || exits[t.id] === undefined) return null
            return (
              <div key={`end-${pid}`} className="pane-overlay" style={frame(rects[pid])}>
                <div className="ended" data-testid="session-ended">
                  <span>Session ended (exit code {exits[t.id]})</span>
                  <button className="primary" onClick={() => void respawn(t, t.launch)}>Restart</button>
                  <button onClick={() => void respawn(t, { mode: 'continue' })} title="claude --continue">Resume last</button>
                  <button onClick={() => closeTerm(t.id)}>Close tab</button>
                </div>
              </div>
            )
          })}
          {paneIds.map((pid) => {
            const t = termById(layout.panes[pid].active ?? '')
            if (!t?.waiting) return null
            const failed = startErrors[t.id]
            return (
              <div key={`wait-${pid}`} className="pane-overlay" style={frame(rects[pid])}>
                <div className="ended" data-testid="session-waiting">
                  <span>{failed ? `Could not start: ${failed}` : 'Starting…'}</span>
                  {failed && <button className="primary" onClick={() => void startWaiting(t)}>Retry</button>}
                  {failed && <button onClick={() => closeTerm(t.id)}>Close tab</button>}
                </div>
              </div>
            )
          })}
          {dividers.map((d) => (
            <div
              key={d.id}
              className={`divider ${d.dir}`}
              data-testid="divider"
              data-dir={d.dir}
              style={d.dir === 'row' ? { left: pct(d.box.x + d.box.w * d.ratio), top: pct(d.box.y), height: pct(d.box.h) } : { top: pct(d.box.y + d.box.h * d.ratio), left: pct(d.box.x), width: pct(d.box.w) }}
              onMouseDown={(e) => startResize(e, d)}
              onDoubleClick={() => updateLayout(equalize)}
              title="Drag to resize · double-click to equalize"
            />
          ))}
          {resizing && <div className="drag-shield" />}
          {drag &&
            paneIds.map((pid) => (
              <div
                key={`drop-${pid}`}
                className="drop-layer"
                style={body(rects[pid])}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(DRAG_MIME)) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  const zone = zoneAt(e)
                  setDropHint((h) => (h?.paneId === pid && h.zone === zone ? h : { paneId: pid, zone }))
                }}
                onDragLeave={() => setDropHint((h) => (h?.paneId === pid ? null : h))}
                onDrop={(e) => {
                  e.preventDefault()
                  const zone = zoneAt(e)
                  const d = drag
                  endDrag()
                  if (d) void dropOn(pid, zone, d)
                }}
              >
                {dropHint?.paneId === pid && <div className={`drop-hint ${dropHint.zone}`} />}
              </div>
            ))}
        </div>
        <div className="statusbar" style={spaceStyle}>
          {selProject && selWt ? (
            <>
              {space && <span className="sb-space" data-testid="sb-space" style={{ color: tintAt(space.color).fg }}>{space.name}</span>}
              <span className="sb-proj">{selProject.name}</span>
              <AccountBadge settings={config.settings} account={activeTerm ? activeTerm.account : accountOf(selProject)} />
              <span>branch: {selWt.branch ?? 'detached'}</span>
              {selGit && <span data-testid="git-summary">{selGit.dirty} changed{selGit.upstream ? ` · ↑${selGit.ahead} ↓${selGit.behind}` : ' · no upstream'}</span>}
              {usage && (
                <button type="button" className={`ctx ${usage.contextTokens / usage.windowTokens > 0.85 ? 'ctx-hot' : usage.contextTokens / usage.windowTokens > 0.6 ? 'ctx-warm' : ''}`} data-testid="ctx-chip" onClick={() => setContextFor({ projectId: selProject.id, path: selWt.path, sessionId: usage.sessionId })} title={`Click for the full /context breakdown\nContext of the newest Claude session here (${usage.model})\ninput ${fmtTok(usage.inputTokens)} · cache read ${fmtTok(usage.cacheReadTokens)} · cache write ${fmtTok(usage.cacheCreationTokens)} · output ${fmtTok(usage.outputTokens)}\nWindow is an estimate (${fmtTok(usage.windowTokens)}).`}>
                  ctx {fmtTok(usage.contextTokens)} / {fmtTok(usage.windowTokens)} · {Math.round((usage.contextTokens / usage.windowTokens) * 100)}%
                </button>
              )}
              <LimitMeters limits={limits.current} />
              {selStatus && <span className={`st st-${selStatus}`} data-testid="wt-status">{STATUS_LABEL[selStatus]}</span>}
              {(servers[selProject.id]?.[selWt.path] ?? []).length > 0 && (
                <span className="srv-status" data-testid="srv-summary">
                  ⚡
                  {(servers[selProject.id]?.[selWt.path] ?? []).map((s) => (
                    <button key={`${s.pid}:${s.port}`} type="button" className="srv-link" data-testid={`srv-open-${s.port}`} title={`${s.command} (pid ${s.pid}): open http://localhost:${s.port}`} onClick={() => void window.api.serverOpen(selProject.id, selWt.path, s.port).catch(showError)}>
                      :{s.port}
                    </button>
                  ))}
                </span>
              )}
              <span className="path">{selWt.path}</span>
              <span className="sb-count">{paneIds.reduce((n, id) => n + layout.panes[id].tabs.length, 0)} open · {paneIds.length} pane{paneIds.length === 1 ? '' : 's'}</span>
            </>
          ) : (
            <span>No worktree selected</span>
          )}
        </div>
      </main>
  )
}
