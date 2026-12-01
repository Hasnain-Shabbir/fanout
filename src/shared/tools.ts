export type ToolId = 'git' | 'claude' | 'editor'

export interface ToolStatus {
  id: ToolId
  label: string
  /** The command that was looked up (for the editor this is the `editorCmd` setting). */
  cmd: string
  found: boolean
  path?: string
  /** Actionable text when not found. */
  advice?: string
}

export function adviceFor(id: ToolId, cmd: string): string {
  switch (id) {
    case 'git':
      return 'git was not found. Install the Xcode Command Line Tools (run "xcode-select --install" in Terminal) or install git with Homebrew, then reopen wt-claude.'
    case 'claude':
      return 'The claude CLI was not found in your login shell. Install Claude Code, log in once in a normal terminal, and make sure "claude" works there (zsh -lic "command -v claude"), then recheck.'
    case 'editor':
      return `"${cmd}" was not found in your login shell. In VS Code run "Shell Command: Install 'code' command in PATH", or change the Editor command in Settings (e.g. code-insiders, cursor). Until then "Open in VS Code" falls back to the VS Code app if it is installed.`
  }
}

/** Parse `command -v` output from a login shell: the first absolute path line, ignoring rc-file noise. */
export function parseCommandV(stdout: string): string | null {
  for (const l of stdout.split('\n')) {
    const t = l.trim()
    if (t.startsWith('/') && !/\s{2,}/.test(t)) return t
  }
  return null
}
