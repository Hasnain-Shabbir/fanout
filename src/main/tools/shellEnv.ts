import { execFile } from 'node:child_process'
import { limited } from '../proc/limiter'
import { userShell } from './resolve'

const MARK = '__FANOUT_ENV__'

/** `env -0` output after our marker (anything the shell's startup files printed comes before it). */
export function parseEnv(out: string): Record<string, string> | null {
  const at = out.lastIndexOf(MARK)
  if (at < 0) return null
  const env: Record<string, string> = {}
  for (const entry of out.slice(at + MARK.length).split('\0')) {
    const eq = entry.indexOf('=')
    if (eq > 0) env[entry.slice(0, eq)] = entry.slice(eq + 1)
  }
  return env.PATH ? env : null
}

let cached: Promise<Record<string, string>> | undefined

/**
 * The login shell's environment, so a chat session sees the same PATH and tools as a terminal (a GUI app gets a minimal one).
 * Read once per run; never logged.
 */
export function shellEnv(): Promise<Record<string, string>> {
  cached ??= limited(
    () =>
      new Promise<Record<string, string>>((res, rej) =>
        execFile(userShell(), ['-l', '-i', '-c', `printf %s ${MARK}; env -0`], { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
          const env = parseEnv(stdout)
          if (env) res(env)
          else rej(new Error(err?.message ?? 'Could not read your shell environment'))
        })
      )
  ).catch((e) => {
    cached = undefined
    throw e
  })
  return cached
}
