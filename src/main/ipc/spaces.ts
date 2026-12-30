import { dialog, nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { MAX_SPACES, isPicture, validateSpace, type SpaceInput } from '../../shared/spaces'
import type { Config } from '../../shared/types'
import { ctx } from '../app/state'
import { project } from './guards'
import { handle } from './handle'

const MAX_PICTURE_BYTES = 10 * 1024 * 1024
const LOGO_PX = 64

const requireSpace = (c: Config, id: string): void => {
  if (!c.spaces.some((s) => s.id === id)) throw new Error('That space no longer exists')
}

export function registerSpaces(): void {
  // Creates (id null) or updates a space; `projectIds` is the full list of projects it should hold.
  handle('spaces:save', (id: string | null, input: SpaceInput, projectIds: string[]): string => {
    const v = validateSpace(input)
    if (!v.ok) throw new Error(v.error)
    const c = ctx.store.get()
    if (id !== null) requireSpace(c, id)
    else if (c.spaces.length >= MAX_SPACES) throw new Error(`At most ${MAX_SPACES} spaces`)
    if (v.value.account && !c.settings.claudeAccounts.some((a) => a.name === v.value.account)) throw new Error('Unknown Claude account')
    if (!Array.isArray(projectIds)) throw new Error('Invalid project list')
    projectIds.forEach(project)
    const spaceId = id ?? randomUUID()
    ctx.store.update((next) => {
      const space = { id: spaceId, ...v.value }
      next.spaces = id === null ? [...next.spaces, space] : next.spaces.map((s) => (s.id === id ? space : s))
      for (const p of next.projects) {
        if (projectIds.includes(p.id)) p.spaceId = spaceId
        else if (p.spaceId === spaceId) delete p.spaceId
      }
    })
    return spaceId
  })

  // Projects stay; they only leave the space.
  handle('spaces:remove', (id: string) => {
    requireSpace(ctx.store.get(), id)
    ctx.store.update((c) => {
      c.spaces = c.spaces.filter((s) => s.id !== id)
      for (const p of c.projects) if (p.spaceId === id) delete p.spaceId
      if (c.ui.activeSpace === id) delete c.ui.activeSpace
    })
  })

  handle('spaces:assign', (projectId: string, spaceId: string | null) => {
    project(projectId)
    if (spaceId !== null) requireSpace(ctx.store.get(), spaceId)
    ctx.store.update((c) => {
      const p = c.projects.find((x) => x.id === projectId)!
      if (spaceId) p.spaceId = spaceId
      else delete p.spaceId
    })
  })

  handle('ui:setSpace', (id: string | null) => {
    if (id !== null) requireSpace(ctx.store.get(), id)
    ctx.store.update((c) => {
      if (id) c.ui.activeSpace = id
      else delete c.ui.activeSpace
    })
  })

  // The file is picked in the native dialog and only its downscaled pixels leave main.
  handle('spaces:pickPicture', async (): Promise<string | null> => {
    const r = await dialog.showOpenDialog(ctx.win!, { title: 'Choose a logo', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }] })
    const file = r.filePaths[0]
    if (r.canceled || !file) return null
    if (statSync(file).size > MAX_PICTURE_BYTES) throw new Error('That picture is larger than 10 MB')
    const image = nativeImage.createFromPath(file)
    if (image.isEmpty()) throw new Error('That file could not be read as a picture')
    const url = image.resize({ width: LOGO_PX, height: LOGO_PX, quality: 'best' }).toDataURL()
    if (!isPicture(url)) throw new Error('That picture cannot be used as a logo')
    return url
  })
}
