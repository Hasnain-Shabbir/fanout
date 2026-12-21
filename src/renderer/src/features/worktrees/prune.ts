/** The one confirm text for `git worktree prune` (create dialog and sidebar), so the user always sees what it does. */
export const confirmPrune = (path: string): boolean =>
  window.confirm(`Git still lists a worktree at\n${path}\nbut that folder is gone.\n\nRun "git worktree prune"? It removes git's records of every worktree in this project whose folder no longer exists. No files or branches are deleted.`)
