import { Tooltip } from '../components/ui/Tooltip'
import { PopMenu } from '../components/ui/primitives'
import { GroupPromptDialog } from '../features/groups/GroupPromptDialog'
import { GroupsDialog } from '../features/groups/GroupsDialog'
import { HooksDialog } from '../features/hooks/HooksDialog'
import { GroupDialog } from '../features/projects/GroupDialog'
import { SpaceDialog } from '../features/spaces/SpaceDialog'
import { GoToFile } from '../features/gotofile/GoToFile'
import { worktreeLabel } from '../lib/names'
import { ProjectSetupDialog } from '../features/projects/ProjectSetupDialog'
import { RenameDialog } from '../features/projects/RenameDialog'
import { QuickSwitcher } from '../features/quickswitch/QuickSwitcher'
import { ServersDialog } from '../features/servers/ServersDialog'
import { SettingsDialog } from '../features/settings/SettingsDialog'
import { ContextDialog } from '../features/terminal/ContextDialog'
import { WorkspaceDialog } from '../features/workspaces/WorkspaceDialog'
import { WorkspacesDialog } from '../features/workspaces/WorkspacesDialog'
import { CreateDialog } from '../features/worktrees/CreateDialog'
import { CleanupDialog } from '../features/worktrees/CleanupDialog'
import { RemoveDialog } from '../features/worktrees/RemoveDialog'
import type { AppModel } from './model'
import type { Sel, Term } from './types'

export function Dialogs({ m }: { m: AppModel }) {
  const { spaceOfProject, spaceFor, setSpaceFor, applySpaces, selectSpace, config, setConfig, worktrees, setWorktrees, gitStatus, servers, snap, terms, layout, toast, setToast, createFor, setCreateFor, removeFor, setRemoveFor, groupFor, setGroupFor, renameFor, setRenameFor, groupsOpen, setGroupsOpen, promptFor, setPromptFor, setupFor, setSetupFor, settingsOpen, setSettingsOpen, tools, switcher, goToFile, setGoToFile, hooksFor, setHooksFor, workspaceOpen, setWorkspaceOpen, serversOpen, setServersOpen, cleanupOpen, setCleanupOpen, workspacesOpen, setWorkspacesOpen, contextFor, setContextFor, menu, setMenu, configRef, showError, sel, refreshGit, refreshProject, recheckTools, openTerminal, openPostCreate, closeTerm, termById, reloadConfig, saveWorkspace, openWorkspace, focusTerm, openGroup, closeSwitcher, paneIds, openFileAt, selProject, selWt } = m

  return (
    <>
      <Tooltip />
      {menu && <PopMenu menu={menu} onClose={() => setMenu(null)} />}
      {goToFile && selProject && selWt && (
        <GoToFile
          projectId={selProject.id}
          worktreePath={selWt.path}
          label={worktreeLabel(selProject, selWt)}
          onClose={() => setGoToFile(false)}
          onPick={(path, line) => {
            setGoToFile(false)
            openFileAt(selProject.id, selWt.path, path, line, { paneId: layout.focus })
          }}
        />
      )}
      {switcher && (
        <QuickSwitcher
          config={config}
          worktrees={worktrees}
          snap={snap}
          gitStatus={gitStatus}
          onClose={closeSwitcher}
          onPick={(p, wt) => {
            closeSwitcher()
            void openTerminal(p, wt, 'claude')
          }}
        />
      )}
      {renameFor && (
        <RenameDialog
          req={renameFor}
          onClose={() => setRenameFor(null)}
        />
      )}
      {groupFor && (
        <GroupDialog
          project={groupFor}
          groups={[...new Set(config.projects.map((p) => p.group?.trim()).filter((g): g is string => !!g))]}
          onClose={() => setGroupFor(null)}
          onSave={async (g) => {
            const p = groupFor
            setGroupFor(null)
            try {
              await window.api.setGroup(p.id, g)
              const { config: c } = await window.api.getConfig()
              setConfig({ ...c })
            } catch (e) {
              showError(e)
            }
          }}
        />
      )}
      {createFor && (
        <CreateDialog
          project={config.projects.find((x) => x.id === createFor.id) ?? createFor}
          onClose={() => setCreateFor(null)}
          onCreated={async (res, runPostCreate) => {
            const p = config.projects.find((x) => x.id === createFor.id) ?? createFor
            setCreateFor(null)
            if (res.envWarning) setToast(res.envWarning)
            else if (res.envCopied.length) setToast(`Copied ${res.envCopied.length}${res.copyTruncated ? '+' : ''} file(s) from the main checkout${res.copyTruncated ? ' (stopped at the size limit)' : ''}`)
            const wts = await window.api.listWorktrees(p.id)
            setWorktrees((w) => ({ ...w, [p.id]: wts }))
            void refreshGit(p.id)
            const wt = wts.find((w) => w.path === res.path)
            if (!wt) return
            await openTerminal(p, wt, 'claude')
            if (runPostCreate && p.postCreateCommand) await openPostCreate(p, wt) // shown in the dialog beforehand; runs only for this new worktree
          }}
        />
      )}
      {spaceFor && (
        <SpaceDialog
          space={spaceFor === 'new' ? null : spaceFor}
          config={config}
          onClose={() => setSpaceFor(null)}
          onError={showError}
          onSaved={(id) => { setSpaceFor(null); void applySpaces().then(() => { if (spaceFor === 'new') selectSpace(id) }).catch(showError) }}
          onRemoved={() => { setSpaceFor(null); void applySpaces().catch(showError) }}
        />
      )}
      {setupFor && (
        <ProjectSetupDialog
          project={config.projects.find((x) => x.id === setupFor.id) ?? setupFor}
          spaceName={spaceOfProject(setupFor.id)?.name}
          accounts={config.settings.claudeAccounts}
          defaultAccountName={config.settings.defaultAccountName}
          onClose={() => setSetupFor(null)}
          onSave={async (cmd, copyEnv, copyPaths, model, account) => {
            const p = setupFor
            try {
              await window.api.setProjectSetup(p.id, { postCreateCommand: cmd, copyEnv, copyPaths, model, account })
              const { config: c } = await window.api.getConfig()
              setConfig({ ...c })
              setSetupFor(null)
            } catch (e) {
              showError(e)
            }
          }}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={config.settings}
          tools={tools}
          onRecheck={recheckTools}
          onClose={() => setSettingsOpen(false)}
          onSaved={(st) => {
            const next = { ...(configRef.current ?? config), settings: st }
            configRef.current = next
            setConfig(next)
          }}
        />
      )}
      {cleanupOpen && (
        <CleanupDialog
          config={config}
          terms={terms}
          servers={servers}
          onClose={() => setCleanupOpen(false)}
          onRemoved={(gone) => {
            for (const g of gone) terms.filter((t) => t.projectId === g.projectId && t.worktreePath === g.path).forEach((t) => closeTerm(t.id))
            config.projects.filter((p) => gone.some((g) => g.projectId === p.id)).forEach((p) => void refreshProject(p))
          }}
        />
      )}
      {removeFor && (
        <RemoveDialog
          project={removeFor.p}
          wt={removeFor.wt}
          liveTerminals={terms.filter((t) => t.projectId === removeFor.p.id && t.worktreePath === removeFor.wt.path)}
          servers={servers[removeFor.p.id]?.[removeFor.wt.path] ?? []}
          onClose={() => setRemoveFor(null)}
          onRemoved={(warning) => {
            const { p, wt } = removeFor
            terms.filter((t) => t.projectId === p.id && t.worktreePath === wt.path).forEach((t) => closeTerm(t.id))
            setRemoveFor(null)
            if (warning) setToast(warning)
            void refreshProject(p)
          }}
        />
      )}
      {hooksFor && <HooksDialog project={hooksFor} onClose={() => setHooksFor(null)} />}
      {groupsOpen && <GroupsDialog config={config} worktrees={worktrees} onClose={() => setGroupsOpen(false)} onChanged={reloadConfig} onWorktreesCreated={(ids) => config.projects.filter((p) => ids.includes(p.id)).forEach((p) => void refreshProject(p))} onError={showError} onOpenGroup={(g) => { setGroupsOpen(false); void openGroup(g) }} />}
      {promptFor && (
        <GroupPromptDialog
          req={promptFor}
          status={promptFor.termId ? snap.pty[promptFor.termId] : undefined}
          onClose={() => setPromptFor(null)}
          onOpenGroup={() => { const g = promptFor.group; setPromptFor(null); void openGroup(g) }}
          onInsert={(text) => {
            const id = promptFor.termId
            setPromptFor(null)
            if (!id) return
            window.api.pty.write(id, text) // typed into the input box only: no Enter, the user reviews and sends it
            focusTerm(id)
          }}
        />
      )}
      {contextFor && <ContextDialog projectId={contextFor.projectId} worktreePath={contextFor.path} sessionId={contextFor.sessionId} onClose={() => setContextFor(null)} />}
      {workspacesOpen && (
        <WorkspacesDialog
          workspaces={config.workspaces}
          openTabs={paneIds.reduce((n, id) => n + layout.panes[id].tabs.length, 0)}
          onSave={saveWorkspace}
          onOpen={openWorkspace}
          onDelete={async (id) => { await window.api.deleteWorkspace(id); await reloadConfig() }}
          onClose={() => setWorkspacesOpen(false)}
        />
      )}
      {serversOpen && (
        <ServersDialog
          config={config}
          worktrees={worktrees}
          onClose={() => setServersOpen(false)}
          onChanged={() => config.projects.forEach((p) => void refreshGit(p.id))}
        />
      )}
      {workspaceOpen && (
        <WorkspaceDialog
          config={config}
          worktrees={worktrees}
          preselect={[sel, ...paneIds.map((pid) => termById(layout.panes[pid].active ?? '')).filter((t): t is Term => !!t).map((t) => ({ projectId: t.projectId, path: t.worktreePath }))].filter((x): x is Sel => !!x)}
          onClose={() => setWorkspaceOpen(false)}
        />
      )}
      {toast && (
        <div className="toast" onClick={() => setToast(null)}>
          <pre>{toast}</pre>
          <span>click to dismiss</span>
        </div>
      )}
    </>
  )
}
