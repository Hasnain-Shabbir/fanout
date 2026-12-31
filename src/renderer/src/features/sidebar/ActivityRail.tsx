import { Bookmark, Files, FolderGit2, FolderTree, GitCompare, Layers, Search, Server, Settings as SettingsIcon, Trash2, Boxes } from 'lucide-react'
import type { AppModel } from '../../app/model'
import { IconButton } from '../../components/ui/primitives'
import type { SideView } from '../../app/types'

const VIEWS: { id: SideView; icon: typeof Files; title: string }[] = [
  { id: 'projects', icon: FolderGit2, title: 'Projects and worktrees' },
  { id: 'explorer', icon: Files, title: 'Explorer: files of the current worktree' },
  { id: 'search', icon: Search, title: 'Search in the files of the current worktree (⇧⌘F)' },
  { id: 'changes', icon: GitCompare, title: 'Changes of the current worktree' }
]

/** The thin icon column that switches what the sidebar shows, with the app-wide tools at the bottom. */
export function ActivityRail({ m }: { m: AppModel }) {
  const { config, setSpaceFor, sideView, setSideView, selGit, serverCount, setWorkspacesOpen, setServersOpen, setCleanupOpen, setGroupsOpen, setWorkspaceOpen, setSettingsOpen } = m
  return (
    <nav className="rail" aria-label="Sidebar views">
      <div className="rail-drag" />
      {VIEWS.map((v) => (
        <span key={v.id} className={`rail-item ${sideView === v.id ? 'on' : ''}`}>
          <IconButton icon={v.icon} title={v.title} size={19} testid={`rail-${v.id}`} onClick={() => setSideView(v.id)} />
          {v.id === 'changes' && !!selGit?.dirty && <span className="rail-count" data-testid="rail-changes-count">{selGit.dirty > 99 ? '99+' : selGit.dirty}</span>}
        </span>
      ))}
      <span className="grow" />
      {config.spaces.length === 0 && <IconButton icon={Boxes} title="Spaces: keep work and personal apart" testid="new-space" onClick={() => setSpaceFor('new')} />}
      <IconButton icon={Bookmark} title="Workspaces: save and reopen this screen" testid="open-workspaces" onClick={() => setWorkspacesOpen(true)} />
      <span className="rail-item">
        <IconButton icon={Server} title="Running servers: see and stop dev servers in every worktree" testid="open-servers" onClick={() => setServersOpen(true)} />
        {serverCount > 0 && <span className="rail-count" data-testid="servers-count">{serverCount}</span>}
      </span>
      <IconButton icon={Trash2} title="Clean up worktrees: see and remove them across all projects" testid="open-cleanup" onClick={() => setCleanupOpen(true)} />
      <IconButton icon={Layers} title="Groups: one feature across several repos, with shared notes" testid="open-groups" onClick={() => setGroupsOpen(true)} />
      <IconButton icon={FolderTree} title="Create a .code-workspace with several worktrees" testid="open-workspace" onClick={() => setWorkspaceOpen(true)} />
      <IconButton icon={SettingsIcon} title="Settings (⌘,)" testid="open-settings" onClick={() => setSettingsOpen(true)} />
    </nav>
  )
}
