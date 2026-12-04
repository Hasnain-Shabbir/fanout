import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { ctx } from '../app/state'
import { isAppUrl } from '../app/trust'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

/** Only the top frame of our own window, showing our own page, may call main. Anything else is dropped. */
export function trustedSender(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const frame = e.senderFrame
  return !!frame && e.sender === ctx.win?.webContents && frame === e.sender.mainFrame && isAppUrl(frame.url, process.env.ELECTRON_RENDERER_URL)
}

/** All handlers return a Result so the renderer gets the real error text (git stderr etc.). */
export function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(channel, async (e, ...args): Promise<Result<T>> => {
    try {
      if (!trustedSender(e)) throw new Error('Request refused: not from the app window')
      return { ok: true, value: await fn(...(args as A)) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}
