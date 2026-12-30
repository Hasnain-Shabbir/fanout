import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { parseSpeechLine, type SpeechEvent } from '../../shared/speech'

const MAX_LINE = 100_000
const MAX_MS = 5 * 60_000
/** How long a stopped helper gets to finish the last words. */
const STOP_MS = 5000

/**
 * One microphone session at a time, run by the speech helper (native/fanout-speech.swift).
 * The audio never reaches the app: only the recognised text does, and it is passed on, never stored or logged.
 */
export class Dictation {
  private session: { id: string; child: ChildProcess; end: () => void; kill: () => void } | null = null
  private checked: Promise<boolean> | null = null

  constructor(
    private helper: string,
    private emit: (chatId: string, event: SpeechEvent) => void
  ) {}

  /** Whether this Mac can do it: the helper exists, macOS is new enough and an English model is installed. */
  async available(): Promise<boolean> {
    this.checked ??= new Promise((resolve) => {
      execFile(this.helper, ['--check'], { timeout: 10_000 }, (err, stdout) => resolve(!err && parseSpeechLine(stdout.trim())?.type === 'ok'))
    })
    const ok = await this.checked
    // A model can be installed while the app runs.
    if (!ok) this.checked = null
    return ok
  }

  start(chatId: string): void {
    this.cancel()
    const child = spawn(this.helper, [], { stdio: ['pipe', 'pipe', 'ignore'] })
    let timers: NodeJS.Timeout[] = []
    let buffer = ''
    let over = false
    const current = () => this.session?.child === child
    const finish = (event: SpeechEvent) => {
      if (over || !current()) return
      over = true
      this.emit(chatId, event)
    }
    const session = {
      id: chatId,
      child,
      end: () => {
        child.stdin!.end()
        timers.push(setTimeout(() => child.kill('SIGKILL'), STOP_MS))
      },
      kill: () => child.kill('SIGKILL')
    }
    this.session = session
    timers = [setTimeout(session.end, MAX_MS)]
    child.stdin!.on('error', () => {})
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (buffer + chunk).split('\n')
      buffer = lines.pop()!.slice(0, MAX_LINE)
      for (const line of lines) {
        const event = parseSpeechLine(line)
        if (!event || event.type === 'ok') continue
        if (event.type === 'done' || event.type === 'error') finish(event)
        else if (!over && current()) this.emit(chatId, event)
      }
    })
    const closed = () => {
      timers.forEach(clearTimeout)
      finish({ type: 'error', message: 'Voice input stopped unexpectedly.' })
      if (current()) this.session = null
    }
    child.on('error', closed)
    child.on('close', closed)
  }

  /** Stop listening; the last words still arrive, then `done`. */
  stop(chatId: string): void {
    if (this.session?.id === chatId) this.session.end()
  }

  /** Drop the session without hearing anything more from it. */
  cancel(chatId?: string): void {
    if (!this.session || (chatId !== undefined && this.session.id !== chatId)) return
    const { kill } = this.session
    this.session = null
    kill()
  }
}
