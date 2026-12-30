/** How the Explorer reaches the open editor of the same worktree, so tabs and drafts follow a rename or a delete. */
export interface OpenEditors {
  unsavedUnder: (path: string) => string[]
  moved: (from: string, to: string) => void
  removed: (path: string) => void
  /** Files were rewritten behind the editor's back. */
  reload: (paths: string[]) => void
}

const editors = new Map<string, OpenEditors>()

export function registerEditors(key: string, api: OpenEditors): () => void {
  editors.set(key, api)
  return () => {
    if (editors.get(key) === api) editors.delete(key)
  }
}

export const editorsFor = (key: string): OpenEditors | undefined => editors.get(key)
