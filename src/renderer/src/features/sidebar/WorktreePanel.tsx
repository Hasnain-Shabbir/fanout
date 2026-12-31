import { ChevronRight } from 'lucide-react'
import type { AppModel } from '../../app/model'
import { keyOf } from '../../app/helpers'
import { Ico } from '../../components/ui/primitives'
import { AccountBadge } from '../../components/ui/AccountBadge'
import { worktreeLabel } from '../../lib/names'
import { ChangesPanel } from '../diff/ChangesPanel'
import { FileTree } from '../files/FileTree'
import { SearchPanel } from '../search/SearchPanel'

/** Explorer, Search or Changes for the current worktree (the one that owns the terminal in the focused pane). */
export function WorktreePanel({ m }: { m: AppModel }) {
  const { config, sideView, selProject, selWt, selGit, terms, filesReveal, activeFile, saveTick, activeTerm, openFileAt, openDiffAt, showError, searchFocus, setSaveTick } = m
  const title = sideView === 'explorer' ? 'Explorer' : sideView === 'search' ? 'Search' : 'Changes'
  if (!selProject || !selWt) {
    return (
      <div className="side-panel">
        <div className="side-title">{title}</div>
        <div className="hint">Click a worktree under Projects to see it here.</div>
      </div>
    )
  }
  const key = keyOf({ projectId: selProject.id, path: selWt.path })
  const filesTab = terms.find((t) => t.kind === 'files' && t.projectId === selProject.id && t.worktreePath === selWt.path)
  // Opening from the sidebar keeps a running terminal visible: the file or diff goes beside it.
  const besideOf = activeTerm && (activeTerm.kind === 'claude' || activeTerm.kind === 'shell' || activeTerm.kind === 'chat') ? activeTerm.id : undefined
  const refreshKey = `${selGit?.dirty ?? ''}:${selGit?.ahead ?? ''}:${saveTick}`
  return (
    <div className="side-panel">
      <div className="side-title">{title}</div>
      <div className="side-where" title={selWt.path}>
        <b>{selProject.name}</b>
        <Ico as={ChevronRight} size={11} />
        <span>{worktreeLabel(selProject, selWt)}</span>
        <AccountBadge settings={config.settings} account={m.accountOf(selProject)} />
      </div>
      {sideView === 'explorer' ? (
        <FileTree
          key={key}
          projectId={selProject.id}
          worktreePath={selWt.path}
          current={filesTab ? (activeFile[filesTab.id] ?? null) : null}
          reveal={filesTab ? (filesReveal[filesTab.id] ?? null) : null}
          refreshKey={refreshKey}
          onOpen={(path) => openFileAt(selProject.id, selWt.path, path, undefined, { besideOf })}
          onError={showError}
        />
      ) : sideView === 'search' ? (
        <SearchPanel
          key={key}
          projectId={selProject.id}
          worktreePath={selWt.path}
          refreshKey={refreshKey}
          focusTick={searchFocus}
          onOpen={(path, line) => openFileAt(selProject.id, selWt.path, path, line, { besideOf })}
          onReplaced={() => setSaveTick((n) => n + 1)}
          onError={showError}
        />
      ) : (
        <ChangesPanel key={key} projectId={selProject.id} worktreePath={selWt.path} refreshKey={refreshKey} onOpen={(path, mode) => openDiffAt(selProject.id, selWt.path, path, mode, besideOf)} />
      )}
    </div>
  )
}
