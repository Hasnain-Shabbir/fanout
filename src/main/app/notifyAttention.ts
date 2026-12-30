import { projectLabel } from '../../shared/spaces'
import { playSound } from '../notify/sound'
import { shouldNotify, worktreeKey, type NotifyKind } from '../status/status'
import { ctx } from './state'

/** Sound and banner for "needs your input" / "finished". Both share the muted and already-looking rules. */
export function notifyAttention(projectId: string, worktreePath: string, kind: NotifyKind): void {
  const p = ctx.store.get().projects.find((x) => x.id === projectId)
  if (!p) return
  const settings = ctx.store.get().settings
  if (!shouldNotify({ enabled: true, muted: !!p.muted, windowFocused: !!ctx.win?.isFocused(), activeKey: ctx.activeKey, key: worktreeKey(p.id, worktreePath) })) return
  void playSound(settings.notifySounds[kind])
  if (!settings.notifyEnabled) return
  ctx.notifier.notify(kind, p.id, worktreePath, projectLabel(ctx.store.get().spaces, p), worktreePath.split('/').pop() || worktreePath)
}
