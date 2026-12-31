import { Dialogs } from './Dialogs'
import { Sidebar } from '../features/sidebar/Sidebar'
import { MainArea } from '../features/panes/MainArea'
import { ReviewView } from '../features/review/ReviewView'
import { worktreeLabel } from '../lib/names'
import { buildModel } from './model'
import { useAppState } from './hooks/useAppState'
import { usePanesGroups } from './hooks/usePanesGroups'
import { useProjectActions } from './hooks/useProjectActions'
import { useReopen } from './hooks/useReopen'
import { useShortcuts } from './hooks/useShortcuts'
import { useTerminals } from './hooks/useTerminals'
import { useWaitingTabs } from './hooks/useWaitingTabs'
import { useWorktreeData } from './hooks/useWorktreeData'

/**
 * Composition root of the UI. State and behaviour live in the hooks under `hooks/` (each receives everything declared
 * before it, so hook order is stable); the screen is `Sidebar`, `MainArea` and `Dialogs`, which read the same model.
 */
export function App() {
  const m1 = useAppState()
  const m2 = { ...m1, ...useWorktreeData(m1) }
  const m3 = { ...m2, ...useTerminals(m2) }
  const m3w = { ...m3, ...useWaitingTabs(m3) }
  const m4 = { ...m3w, ...useProjectActions(m3w) }
  useReopen(m3)
  const m5 = { ...m4, ...usePanesGroups(m4) }
  const m6 = { ...m5, ...useShortcuts(m5) }
  const { config } = m6
  if (!config) return <div className="empty">Loading…</div>
  const m = { ...m6, ...buildModel({ ...m6, config }), config }

  const reviewProject = m.review && config.projects.find((p) => p.id === m.review!.projectId)
  const reviewWt = reviewProject && m.worktrees[reviewProject.id]?.find((w) => w.path === m.review!.path)

  return (
    <div className={`app ${config.ui.sidebarHidden ? 'no-sidebar' : ''}`}>
      <Sidebar m={m} />
      <MainArea m={m} />
      <Dialogs m={m} />
      {reviewProject && reviewWt && (
        <ReviewView
          key={reviewWt.path}
          projectId={reviewProject.id}
          path={reviewWt.path}
          label={`${reviewProject.name} / ${worktreeLabel(reviewProject, reviewWt)}`}
          needsCount={m.needsCount}
          onClose={() => m.setReview(null)}
          onAttention={() => m.act.current('next-attention')}
        />
      )}
    </div>
  )
}
