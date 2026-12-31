import { projectLabel } from '../../shared/spaces'
import type { WaitingItem } from '../notify/tray'
import { needsInputCount } from '../status/status'
import { E2E_BACKGROUND, ctx } from './state'

export function updateBadge(): void {
  const muted = new Set(ctx.store.get().projects.filter((p) => p.muted).map((p) => p.id))
  ctx.notifier.setBadge(needsInputCount(ctx.lastWorktreeStatus, muted))
  if (E2E_BACKGROUND) return
  const projects = ctx.store.get().projects
  const waiting: WaitingItem[] = []
  for (const [k, s] of Object.entries(ctx.lastWorktreeStatus)) {
    if (s !== 'needs-input') continue
    const [projectId, ...rest] = k.split('::')
    const path = rest.join('::')
    const p = projects.find((x) => x.id === projectId)
    if (!p || muted.has(projectId)) continue
    waiting.push({ projectId, path, label: `${projectLabel(ctx.store.get().spaces, p)} / ${path.split('/').pop() || path}` })
  }
  ctx.tray.update(waiting)
}
