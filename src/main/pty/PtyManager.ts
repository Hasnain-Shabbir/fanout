import { randomUUID } from 'node:crypto'
import * as pty from 'node-pty'
import type { SessionLaunch, TerminalKind } from '../../shared/types'
import { buildClaudeCommand, buildPostCreateInput } from '../claude/command'
import { validDims } from './dims'
import { killWithEscalation, shutdownAll, type ShutdownResult } from './killer'

interface Entry {
  proc: pty.IPty
  worktreePath: string
  requestedKill: boolean
}

export interface SpawnOptions {
  cwd: string
  kind: TerminalKind
  cols: number
  rows: number
  shell: string
  autoStartClaude: boolean
  claudeArgs: string[]
  /** The project's account (CLAUDE_CONFIG_DIR); absent = the default login. */
  configDir?: string
  /** Group sessions: `--add-dir <group folder>` and a short role pointer, built in main from the group's config. */
  groupArgs?: string[]
  /** Explicit launch (resume/continue/new): always starts claude. Undefined: honors autoStartClaude. */
  session?: SessionLaunch
  /** A fresh conversation's id (`--session-id`); only for a new session. */
  newSessionId?: string
  /** Shell kind only: typed into the shell once its prompt is up (post-create command; output stays visible, the shell stays open). */
  postCreateCommand?: string
}

export function cleanEnv(base: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(base)) {
    if (v === undefined) continue
    // Don't leak Electron / nested-Claude markers into the user's shell.
    if (k === 'ELECTRON_RUN_AS_NODE' || k === 'CLAUDECODE' || k === 'CLAUDE_CONFIG_DIR' || k.startsWith('CLAUDE_CODE_') || k.startsWith('ELECTRON_')) continue
    env[k] = v
  }
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  env.TERM_PROGRAM = 'fanout'
  return env
}

export class PtyManager {
  private ptys = new Map<string, Entry>()

  constructor(
    private onData: (id: string, data: string) => void,
    private onExit: (id: string, code: number, requested: boolean) => void
  ) {}

  spawn(opts: SpawnOptions): string {
    const id = randomUUID()
    const dims = validDims(opts.cols, opts.rows) ?? { cols: 100, rows: 30 }
    // Login + interactive shell so PATH/nvm/etc. match the user's normal terminal.
    const proc = pty.spawn(opts.shell, ['-l', '-i'], {
      name: 'xterm-256color',
      cols: dims.cols,
      rows: dims.rows,
      cwd: opts.cwd,
      // FANOUT_PTY lets an opt-in status hook (see hooks/) say which terminal an event came from.
      env: { ...cleanEnv(process.env), ...(opts.configDir ? { CLAUDE_CONFIG_DIR: opts.configDir } : {}), FANOUT_PTY: id }
    })
    this.ptys.set(id, { proc, worktreePath: opts.cwd, requestedKill: false })
    // Typed into the shell as `exec claude ...`, so the pty ends when claude ends (the UI shows "Session ended").
    // Wait until the shell's startup output goes quiet (prompt drawn) so zsh plugins don't see
    // type-ahead mid-init; give up waiting after 4s.
    const startCmd =
      opts.kind === 'claude' && (opts.session || opts.autoStartClaude)
        ? buildClaudeCommand(opts.claudeArgs, opts.session, opts.groupArgs, opts.newSessionId)
        : opts.kind === 'shell' && opts.postCreateCommand
          ? buildPostCreateInput(opts.postCreateCommand)
          : null
    let started = startCmd === null
    let idleTimer: NodeJS.Timeout | undefined
    const startNow = () => {
      if (started) return
      started = true
      clearTimeout(idleTimer)
      clearTimeout(maxTimer)
      if (this.ptys.has(id)) proc.write(startCmd!)
    }
    const maxTimer = setTimeout(startNow, 4000)
    proc.onData((d) => {
      this.onData(id, d)
      if (!started) {
        clearTimeout(idleTimer)
        idleTimer = setTimeout(startNow, 350)
      }
    })
    proc.onExit(({ exitCode }) => {
      clearTimeout(idleTimer)
      clearTimeout(maxTimer)
      const requested = this.ptys.get(id)?.requestedKill ?? false
      this.ptys.delete(id)
      this.onExit(id, exitCode, requested)
    })
    return id
  }

  write(id: string, data: string): void {
    this.ptys.get(id)?.proc.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    const dims = validDims(cols, rows)
    if (!dims) return
    try {
      this.ptys.get(id)?.proc.resize(dims.cols, dims.rows)
    } catch {
      /* pty already closed */
    }
  }

  kill(id: string): void {
    const e = this.ptys.get(id)
    if (!e) return
    e.requestedKill = true
    // SIGHUP, then SIGKILL if it is still there a second later: node-pty joins a waitpid thread per pty at
    // teardown, so a child that ignores SIGHUP (seen when killed right after spawn under load) hangs quit.
    killWithEscalation({
      hup: () => {
        try {
          e.proc.kill()
        } catch {
          /* already gone */
        }
      },
      sigkill: () => {
        try {
          process.kill(e.proc.pid, 'SIGKILL')
        } catch {
          /* already gone */
        }
      },
      exited: () => this.ptys.get(id) !== e,
      schedule: (fn, ms) => setTimeout(fn, ms).unref()
    })
  }

  killForWorktree(worktreePath: string): void {
    for (const [id, e] of this.ptys) if (e.worktreePath === worktreePath) this.kill(id)
  }

  killAll(): void {
    for (const id of [...this.ptys.keys()]) this.kill(id)
  }

  /** Quit path: hang up everyone, wait (bounded) for exits, SIGKILL stragglers. Resolves within ~2s no matter what. */
  shutdown(): Promise<ShutdownResult> {
    return shutdownAll({
      alive: () => this.ptys.size,
      killAll: () => this.killAll(),
      sigkillAll: () => {
        for (const e of this.ptys.values()) {
          try {
            process.kill(e.proc.pid, 'SIGKILL')
          } catch {
            /* already gone */
          }
        }
      },
      sleep: (ms) => new Promise((r) => setTimeout(r, ms))
    })
  }

  count(): number {
    return this.ptys.size
  }
}
