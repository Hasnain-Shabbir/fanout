/** The "Always allow" list of each project, kept in Fanout's own config (never in Claude's settings files). */
import { emptyAllow, isEmptyAllow, mergeAllow, sanitizeAllow, type ChatAllow } from '../../shared/chatAllow'
import { ctx } from '../app/state'
import type { AllowMemory } from './ChatManager'

export function saveAllow(projectId: string, allow: ChatAllow): void {
  ctx.store.update((c) => {
    const p = c.projects.find((x) => x.id === projectId)
    if (!p) return
    if (isEmptyAllow(allow)) delete p.chatAllow
    else p.chatAllow = allow
  })
}

const read = (projectId: string): ChatAllow => {
  const p = ctx.store.get().projects.find((x) => x.id === projectId)
  return p ? sanitizeAllow(p.chatAllow) : emptyAllow()
}

export const allowMemory: AllowMemory = { get: read, add: (projectId, allow) => saveAllow(projectId, mergeAllow(read(projectId), allow)) }
