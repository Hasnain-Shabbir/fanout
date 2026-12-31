import { Dialogs } from './Dialogs'
import { Sidebar } from '../features/sidebar/Sidebar'
import { MainArea } from '../features/panes/MainArea'
import { buildModel } from './model'
import { useAppState } from './hooks/useAppState'
import { usePanesGroups } from './hooks/usePanesGroups'
import { useProjectActions } from './hooks/useProjectActions'
import { useReopen } from './hooks/useReopen'
import { useShortcuts } from './hooks/useShortcuts'
import { useTerminals } from './hooks/useTerminals'
import { useWorktreeData } from './hooks/useWorktreeData'

/**
 * Composition root of the UI. State and behaviour live in the hooks under `hooks/` (each receives everything declared
 * before it, so hook order is stable); the screen is `Sidebar`, `MainArea` and `Dialogs`, which read the same model.
 */
export function App() {
  const m1 = useAppState()
  const m2 = { ...m1, ...useWorktreeData(m1) }
  const m3 = { ...m2, ...useTerminals(m2) }
  const m4 = { ...m3, ...useProjectActions(m3) }
  useReopen(m3)
  const m5 = { ...m4, ...usePanesGroups(m4) }
  const m6 = { ...m5, ...useShortcuts(m5) }
  const { config } = m6
  if (!config) return <div className="empty">Loading…</div>
  const m = { ...m6, ...buildModel({ ...m6, config }), config }

  return (
    <div className={`app ${config.ui.sidebarHidden ? 'no-sidebar' : ''}`}>
      <Sidebar m={m} />
      <MainArea m={m} />
      <Dialogs m={m} />
    </div>
  )
}
