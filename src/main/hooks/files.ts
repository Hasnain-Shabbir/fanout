/**
 * Filesystem side of the status hooks: the app-owned script/events paths, safe read/write of a worktree's
 * `.claude/settings.local.json`, and the events-file watcher. Pure Node (no Electron). Never touches `~/.claude`.
 */
import { closeSync, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, unlinkSync, watch, writeFileSync, chmodSync, type FSWatcher } from 'node:fs'
import { StringDecoder } from 'node:string_decoder'
import { basename, join } from 'node:path'
import { HOOK_SCRIPT_NAME, SETTINGS_REL_PATH } from '../../shared/hooksConfig'
import { EventStream, hookScript, type HookEvent } from './events'

export interface HookPaths {
  dir: string
  script: string
  events: string
}

export function hookPaths(dataDir: string): HookPaths {
  const dir = join(dataDir, 'hooks')
  return { dir, script: join(dir, HOOK_SCRIPT_NAME), events: join(dir, 'events.log') }
}

/** Write (or refresh) the hook script under the app's own data dir. Returns the script text. */
export function ensureHookScript(paths: HookPaths): string {
  const text = hookScript(paths.events)
  mkdirSync(paths.dir, { recursive: true })
  let current: string | null = null
  try {
    current = readFileSync(paths.script, 'utf8')
  } catch {
    /* missing */
  }
  if (current !== text) {
    const tmp = `${paths.script}.tmp-${process.pid}`
    writeFileSync(tmp, text, { mode: 0o755 })
    renameSync(tmp, paths.script)
  }
  chmodSync(paths.script, 0o755)
  return text
}

const MAX_SETTINGS_BYTES = 1024 * 1024

/** `.claude` and the settings file must be real (not symlinks) so a write cannot be redirected elsewhere. */
function assertPlain(path: string, what: string): 'missing' | 'dir' | 'file' {
  let st
  try {
    st = lstatSync(path)
  } catch {
    return 'missing'
  }
  if (st.isSymbolicLink()) throw new Error(`${what} is a symlink; refusing to touch it`)
  return st.isDirectory() ? 'dir' : st.isFile() ? 'file' : (() => { throw new Error(`${what} is not a regular file or folder`) })()
}

export function settingsFileFor(worktreePath: string): { dir: string; file: string } {
  return { dir: join(worktreePath, '.claude'), file: join(worktreePath, SETTINGS_REL_PATH) }
}

/** Current text of `<worktree>/.claude/settings.local.json`, or null if it does not exist. */
export function readSettingsFile(worktreePath: string): string | null {
  const { dir, file } = settingsFileFor(worktreePath)
  const d = assertPlain(dir, '.claude')
  if (d === 'missing') return null
  if (d !== 'dir') throw new Error('.claude is not a folder')
  const f = assertPlain(file, SETTINGS_REL_PATH)
  if (f === 'missing') return null
  if (f !== 'file') throw new Error(`${SETTINGS_REL_PATH} is not a regular file`)
  if (statSync(file).size > MAX_SETTINGS_BYTES) throw new Error(`${SETTINGS_REL_PATH} is unexpectedly large; not touching it`)
  return readFileSync(file, 'utf8')
}

/** Atomic write (temp file in the same folder + rename), keeping an existing file's permissions. */
export function writeSettingsFile(worktreePath: string, text: string): void {
  const { dir, file } = settingsFileFor(worktreePath)
  const d = assertPlain(dir, '.claude')
  if (d === 'file') throw new Error('.claude is not a folder')
  if (d === 'missing') mkdirSync(dir)
  const f = assertPlain(file, SETTINGS_REL_PATH)
  const mode = f === 'file' ? statSync(file).mode & 0o777 : 0o644
  const tmp = join(dir, `.settings.local.json.wt-claude-${process.pid}.tmp`)
  const fd = openSync(tmp, 'w', mode)
  try {
    writeFileSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  try {
    renameSync(tmp, file)
  } catch (e) {
    try {
      unlinkSync(tmp)
    } catch {
      /* best effort */
    }
    throw e
  }
}

const MAX_READ = 1024 * 1024
const COMPACT_AT = 4 * 1024 * 1024

/**
 * Tails the events file. Tolerates a missing file, truncation/rotation, garbage and partial lines (the
 * stream parser skips what it cannot parse). No polling timer: it reads when the OS reports a change.
 */
export class EventsWatcher {
  private offset = 0
  private stream = new EventStream()
  private decoder = new StringDecoder('utf8')
  private watcher: FSWatcher | null = null
  private pending: NodeJS.Timeout | null = null
  private ino = 0

  constructor(
    private paths: HookPaths,
    private onEvents: (events: HookEvent[]) => void
  ) {}

  /** Start fresh: events from before this app run describe terminals that no longer exist. */
  start(): void {
    mkdirSync(this.paths.dir, { recursive: true })
    try {
      if (!existsSync(this.paths.events) || statSync(this.paths.events).isFile()) writeFileSync(this.paths.events, '')
    } catch {
      /* unwritable dir: hooks simply will not work; heuristics remain */
    }
    this.offset = 0
    try {
      this.watcher = watch(this.paths.dir, { persistent: false }, (_t, name) => {
        if (name && name !== basename(this.paths.events)) return
        this.schedule()
      })
      this.watcher.on('error', () => undefined)
    } catch {
      /* cannot watch: no hook events; heuristics remain */
    }
  }

  stop(): void {
    this.watcher?.close()
    this.watcher = null
    if (this.pending) clearTimeout(this.pending)
    this.pending = null
  }

  private schedule(): void {
    if (this.pending) return
    this.pending = setTimeout(() => {
      this.pending = null
      this.drain()
    }, 15)
  }

  /** Read whatever was appended since the last read (public for tests). */
  drain(): void {
    let fd: number | null = null
    try {
      const lst = lstatSync(this.paths.events)
      if (!lst.isFile()) return // a symlink or something odd: never follow it
      fd = openSync(this.paths.events, 'r')
      const st = fstatSync(fd)
      if (st.ino !== this.ino || st.size < this.offset) {
        // replaced or truncated: start over from the top
        this.ino = st.ino
        this.offset = 0
        this.stream.reset()
        this.decoder = new StringDecoder('utf8')
      }
      while (this.offset < st.size) {
        const buf = Buffer.alloc(Math.min(MAX_READ, st.size - this.offset))
        const n = readSync(fd, buf, 0, buf.length, this.offset)
        if (n <= 0) break
        this.offset += n
        const evs = this.stream.feed(this.decoder.write(buf.subarray(0, n)))
        if (evs.length) this.onEvents(evs)
      }
      if (this.offset > COMPACT_AT) {
        // Keep the file small. A line appended in this instant may be lost; events are status hints only.
        writeFileSync(this.paths.events, '')
        this.offset = 0
        this.stream.reset()
      }
    } catch {
      /* missing file etc.: nothing to read */
    } finally {
      if (fd !== null) closeSync(fd)
    }
  }

  get rejectedLines(): number {
    return this.stream.rejected
  }
}

