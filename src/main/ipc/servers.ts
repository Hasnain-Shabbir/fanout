import { shell } from 'electron'
import type { ServerInfo } from '../../shared/types'
import { listWorktrees } from '../git/git'
import { serversByWorktree } from '../servers/servers'
import { knownWorktree, project } from './guards'
import { handle } from './handle'

export function registerServers(): void {
  // Dev servers per worktree: passive detection (lsof listeners whose cwd is inside the worktree). Read-only; the two
  // actions below re-scan first and only touch a port/pid that is currently attributed to that exact worktree.
  handle('servers:list', async (projectId: string, fresh?: boolean): Promise<Record<string, ServerInfo[]>> => {
    const p = project(projectId)
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    return serversByWorktree(wts.map((w) => w.path), fresh === true) // `fresh`: the Servers dialog (open/refresh) skips the short cache
  })

  const attributedServer = async (projectId: string, path: string, match: (s: ServerInfo) => boolean): Promise<ServerInfo> => {
    const { wt } = await knownWorktree(projectId, path)
    const found = (await serversByWorktree([wt.path], true))[wt.path]?.find(match)
    if (!found) throw new Error('That server is no longer running in this worktree')
    return found
  }

  handle('servers:open', async (projectId: string, path: string, port: number) => {
    if (!Number.isInteger(port)) throw new Error('Invalid port')
    const s = await attributedServer(projectId, path, (x) => x.port === port)
    await shell.openExternal(`http://localhost:${s.port}`)
  })

  handle('servers:stop', async (projectId: string, path: string, pid: number) => {
    if (!Number.isInteger(pid) || pid <= 1) throw new Error('Invalid process id')
    const s = await attributedServer(projectId, path, (x) => x.pid === pid)
    process.kill(s.pid, 'SIGTERM') // polite stop; the user can run it again
  })
}
