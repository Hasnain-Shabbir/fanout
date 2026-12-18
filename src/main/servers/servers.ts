/**
 * Which dev servers run in which worktree. Passive and read-only: list TCP listeners with `lsof`, read each process's
 * working directory, and attribute it to the worktree that contains it. Nothing here starts, signals or inspects
 * process output; pure Node (no Electron).
 */
import { execFile } from 'node:child_process'
import { limited } from '../proc/limiter'
import { realpathSync } from 'node:fs'
import type { ServerInfo } from '../../shared/types'

export interface Listener {
  pid: number
  command: string
  port: number
}

/** Parse `lsof -nP -iTCP -sTCP:LISTEN -F pcn`. Deduplicates IPv4/IPv6 twins of the same (pid, port). */
export function parseListeners(out: string): Listener[] {
  const res: Listener[] = []
  const seen = new Set<string>()
  let pid = 0
  let command = ''
  for (const line of out.split('\n')) {
    const tag = line[0]
    const val = line.slice(1)
    if (tag === 'p') {
      pid = Number(val)
      command = ''
    } else if (tag === 'c') command = val
    else if (tag === 'n' && pid > 0) {
      const m = /:(\d{1,5})$/.exec(val)
      const port = m ? Number(m[1]) : 0
      if (port < 1 || port > 65535) continue
      const key = `${pid}:${port}`
      if (seen.has(key)) continue
      seen.add(key)
      res.push({ pid, command, port })
    }
  }
  return res
}

/** Parse `lsof -a -d cwd -Fpn -p ...` into pid -> working directory. */
export function parseCwds(out: string): Map<number, string> {
  const m = new Map<number, string>()
  let pid = 0
  for (const line of out.split('\n')) {
    if (line[0] === 'p') pid = Number(line.slice(1))
    else if (line[0] === 'n' && pid > 0) m.set(pid, line.slice(1))
  }
  return m
}

/** Parse `ps -o pid=,rss=,pcpu= -p ...` (rss in KB) into pid -> { memMb, cpu }. */
export function parsePs(out: string): Map<number, { memMb: number; cpu: number }> {
  const m = new Map<number, { memMb: number; cpu: number }>()
  for (const line of out.split('\n')) {
    const f = line.trim().split(/\s+/)
    const pid = Number(f[0])
    const rss = Number(f[1])
    const cpu = Number(f[2])
    if (pid > 0 && Number.isFinite(rss) && Number.isFinite(cpu)) m.set(pid, { memMb: Math.round(rss / 1024), cpu })
  }
  return m
}

/** Helper processes that listen on random local ports but are not the user's dev servers. */
const NOISE = /^(Code|Cursor|Electron|Windsurf|Slack|Dropbox|rapportd|ControlCe|sharingd|identitys|mDNSResp)/

const inside = (cwd: string, root: string) => cwd === root || cwd.startsWith(root.endsWith('/') ? root : root + '/')

/**
 * Attribute listeners to worktrees by the process's working directory (longest matching worktree path wins, so a
 * worktree nested inside the main checkout is not swallowed by it). Listeners outside every worktree are dropped.
 */
export function attribute(listeners: Listener[], cwds: Map<number, string>, worktreePaths: string[], real: (p: string) => string = (p) => p, usage: Map<number, { memMb: number; cpu: number }> = new Map()): Record<string, ServerInfo[]> {
  const roots = worktreePaths.flatMap((p) => {
    const r = real(p)
    return r === p ? [{ path: p, root: p }] : [{ path: p, root: p }, { path: p, root: r }]
  })
  const out: Record<string, ServerInfo[]> = {}
  for (const l of listeners) {
    if (NOISE.test(l.command)) continue
    const cwd = cwds.get(l.pid)
    if (!cwd) continue
    let best: { path: string; root: string } | null = null
    for (const r of roots) if (inside(cwd, r.root) && (!best || r.root.length > best.root.length)) best = r
    if (!best) continue
    ;(out[best.path] ??= []).push({ pid: l.pid, command: l.command, port: l.port, ...usage.get(l.pid) })
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.port - b.port)
  return out
}

const run = (args: string[]): Promise<string> => limited(() => runRaw(args)).catch(() => '')

const runPs = (pids: number[]): Promise<string> =>
  limited(
    () =>
      new Promise<string>((resolve) => {
        execFile('ps', ['-o', 'pid=,rss=,pcpu=', '-p', pids.join(',')], { timeout: 5000, env: { ...process.env, LC_ALL: 'C' } }, (_err, stdout) => resolve(stdout ?? ''))
      })
  ).catch(() => '')

const runRaw = (args: string[]): Promise<string> =>
  new Promise((resolve) => {
    // lsof exits 1 when some pid vanished or nothing matched; stdout is still what we want.
    execFile('lsof', args, { timeout: 5000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } }, (_err, stdout) => resolve(stdout ?? ''))
  })

const safeReal = (p: string): string => {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}

interface Scan {
  at: number
  listeners: Listener[]
  cwds: Map<number, string>
  usage: Map<number, { memMb: number; cpu: number }>
}
let cache: Scan | null = null
let inflight: Promise<Scan> | null = null
const CACHE_MS = 4000

/** One lsof scan shared by every caller within a few seconds (several projects polled in one tick cost one scan). */
async function scan(force = false): Promise<Scan> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache
  if (inflight && !force) return inflight
  inflight = (async () => {
    const listeners = parseListeners(await run(['-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcn']))
    const pids = [...new Set(listeners.filter((l) => !NOISE.test(l.command)).map((l) => l.pid))]
    const cwds = pids.length ? parseCwds(await run(['-a', '-d', 'cwd', '-Fpn', '-p', pids.join(',')])) : new Map<number, string>()
    const attributed = pids.filter((p) => cwds.has(p))
    const usage = attributed.length ? parsePs(await runPs(attributed)) : new Map<number, { memMb: number; cpu: number }>()
    cache = { at: Date.now(), listeners, cwds, usage }
    return cache
  })().finally(() => {
    inflight = null
  })
  return inflight
}

/** Servers per worktree path for the given worktrees. `force` bypasses the short cache (used right before acting on one). */
export async function serversByWorktree(worktreePaths: string[], force = false): Promise<Record<string, ServerInfo[]>> {
  const s = await scan(force)
  return attribute(s.listeners, s.cwds, worktreePaths, safeReal, s.usage)
}
