import { app } from 'electron'
import { checkForUpdate } from '../update/check'
import { ctx, send } from './state'

const DAY_MS = 24 * 60 * 60 * 1000

/** Opt-in (Settings > Updates, off by default): at most one check per 24 h, run after startup. Tells the renderer only the version number. */
export async function maybeCheckForUpdate(): Promise<void> {
  const cfg = ctx.store.get()
  if (!cfg.settings.updateCheck) return
  if (Date.now() - (cfg.ui.updateCheckedAt ?? 0) < DAY_MS) return
  const r = await checkForUpdate(app.getVersion())
  if (r.status === 'error') return // retried on the next start; not worth a message
  ctx.store.update((c) => {
    c.ui.updateCheckedAt = Date.now()
  })
  if (r.status === 'available') send('update:available', r.latest)
}
