import { ipcMain } from 'electron'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

/** All handlers return a Result so the renderer gets the real error text (git stderr etc.). */
export function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_e, ...args): Promise<Result<T>> => {
    try {
      return { ok: true, value: await fn(...(args as A)) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
}
