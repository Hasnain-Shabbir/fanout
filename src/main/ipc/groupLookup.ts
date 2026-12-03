import { app } from 'electron'
import type { Group } from '../../shared/types'
import { ctx } from '../app/state'
import { groupDirOf } from '../groups/folder'

export const dataDir = () => app.getPath('userData')
export const groupOf = (id: string): Group => {
  const g = ctx.store.get().groups.find((x) => x.id === id)
  if (!g) throw new Error('Unknown group')
  return g
}
export const groupFolder = (g: Group) => groupDirOf(dataDir(), g.slug)
