import { execFile } from 'node:child_process'
import { adviceFor, parseCommandV } from '../../shared/tools'
import type { ToolStatus } from '../../shared/tools'
import { ctx } from '../app/state'
import { limited } from '../proc/limiter'

let resolvedShell: string | undefined
export function userShell(): string {
  return (resolvedShell ??= process.env.SHELL || '/bin/zsh')
}

/** GUI apps get a minimal PATH, so resolve tools via the user's login shell (fixed script, no interpolation). */
export function resolveTool(cmd: string): Promise<string | null> {
  return limited(() => resolveToolRaw(cmd)).catch(() => null)
}

function resolveToolRaw(cmd: string): Promise<string | null> {
  return new Promise((res) => {
    if (!/^[A-Za-z0-9._-]+$/.test(cmd)) return res(null)
    execFile(userShell(), ['-l', '-i', '-c', 'command -v "$1"', 'sh', cmd], { timeout: 8000 }, (err, stdout) => {
      const path = parseCommandV(stdout)
      res(err || !path ? null : path)
    })
  })
}

export async function checkTools(): Promise<ToolStatus[]> {
  const editorCmd = ctx.store.get().settings.editorCmd
  const want: Pick<ToolStatus, 'id' | 'label' | 'cmd'>[] = [
    { id: 'git', label: 'git', cmd: 'git' },
    { id: 'claude', label: 'Claude Code', cmd: 'claude' },
    { id: 'editor', label: 'Editor', cmd: editorCmd }
  ]
  return Promise.all(
    want.map(async (t) => {
      const path = await resolveTool(t.cmd)
      return path ? { ...t, found: true, path } : { ...t, found: false, advice: adviceFor(t.id, t.cmd) }
    })
  )
}

export function run(file: string, args: string[]): Promise<void> {
  return new Promise((res, rej) => execFile(file, args, (err, _o, stderr) => (err ? rej(new Error(stderr.trim() || err.message)) : res())))
}
