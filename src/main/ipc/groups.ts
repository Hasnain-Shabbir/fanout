import { dialog, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { sep } from 'node:path'
import { OTHER_ACTIONS, buildGroupPrompt, isPromptAction } from '../../shared/groupPrompts'
import { uniqueSlug } from '../../shared/groupTemplates'
import type { RoleLine } from '../../shared/groupTemplates'
import { validateLabel } from '../../shared/settingsValidation'
import type { Group, GroupMember, GroupPromptResult, Worktree } from '../../shared/types'
import { ctx } from '../app/state'
import { listWorktrees } from '../git/git'
import { copyAdrs, groupDirOf, groupsRoot, removeGroupFolder, scaffoldGroupFolder, writeGroupDoc } from '../groups/folder'
import { importScope, scopeStatus } from '../groups/scope'
import type { ImportResult, ScopeStatus } from '../groups/scope'
import { isInside } from '../links/links'
import { resolveTool, run } from '../tools/resolve'
import { dataDir, groupFolder, groupOf } from './groupLookup'
import { knownWorktree, safeReal } from './guards'
import { handle } from './handle'

export function registerGroups(): void {
  /** Members must be worktrees of known projects (from git's own list); roles are display labels. */
  const checkMembers = async (input: unknown): Promise<GroupMember[]> => {
    if (!Array.isArray(input) || input.length < 1 || input.length > 4) throw new Error('A group needs 1 to 4 worktrees')
    const out: GroupMember[] = []
    for (const m of input as Partial<GroupMember>[]) {
      if (typeof m?.projectId !== 'string' || typeof m?.worktreePath !== 'string') throw new Error('Invalid member')
      const role = validateLabel(m.role, true)
      if (!role.ok) throw new Error(`Role: ${role.error}`)
      await knownWorktree(m.projectId, m.worktreePath)
      if (out.some((o) => o.projectId === m.projectId && o.worktreePath === m.worktreePath)) throw new Error('The same worktree is listed twice')
      out.push({ projectId: m.projectId, worktreePath: m.worktreePath, role: role.value! })
    }
    return out
  }
  const rolesOf = async (members: GroupMember[]): Promise<RoleLine[]> => {
    const cache = new Map<string, Worktree[]>()
    const lines: RoleLine[] = []
    for (const m of members) {
      const p = ctx.store.get().projects.find((x) => x.id === m.projectId)
      if (!p) continue
      if (!cache.has(p.id)) cache.set(p.id, await listWorktrees(p.repoPath).catch(() => []))
      const wt = cache.get(p.id)!.find((w) => w.path === m.worktreePath)
      lines.push({ role: m.role, label: `${p.name} / ${p.worktreeNames?.[m.worktreePath] ?? wt?.branch ?? m.worktreePath.split('/').pop()}`, path: m.worktreePath })
    }
    return lines
  }

  handle('groups:create', async (input: { name: string; members: GroupMember[] }): Promise<Group> => {
    const name = validateLabel(input?.name, true)
    if (!name.ok) throw new Error(name.error)
    const members = await checkMembers(input.members)
    // Avoid folders already on disk too (a group removed with "keep the folder" must not be silently reused).
    const onDisk = existsSync(groupsRoot(dataDir())) ? readdirSync(groupsRoot(dataDir())) : []
    const slug = uniqueSlug(name.value!, [...ctx.store.get().groups.map((g) => g.slug), ...onDisk])
    const g: Group = { id: randomUUID(), name: name.value!, slug, members, createdAt: Date.now() }
    scaffoldGroupFolder(groupDirOf(dataDir(), slug), g.name, await rolesOf(members))
    ctx.store.update((c) => {
      c.groups.push(g)
    })
    return g
  })

  handle('groups:update', async (id: string, input: { name: string; members: GroupMember[] }): Promise<Group> => {
    const g = groupOf(id)
    const name = validateLabel(input?.name, true)
    if (!name.ok) throw new Error(name.error)
    const members = await checkMembers(input.members)
    scaffoldGroupFolder(groupFolder(g), name.value!, [])
    writeGroupDoc(groupFolder(g), name.value!, await rolesOf(members))
    return ctx.store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      x.name = name.value!
      x.members = members
    }).groups.find((y) => y.id === id)!
  })

  // Removing a group forgets it; the folder is only deleted when asked (it may hold the only copy of the ADRs).
  handle('groups:remove', (id: string, deleteFolder: boolean) => {
    const g = groupOf(id)
    if (deleteFolder === true) removeGroupFolder(dataDir(), g.slug)
    ctx.store.update((c) => {
      c.groups = c.groups.filter((x) => x.id !== id)
    })
  })

  handle('groups:chooseReference', async (id: string): Promise<Group> => {
    const g = groupOf(id)
    const r = await dialog.showOpenDialog(ctx.win!, { title: 'Folder that holds the original scope (read only)', properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return g
    const real = realpathSync(r.filePaths[0])
    return ctx.store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      if (x.referenceDir !== real) delete x.scopeEntries // entries are relative to the old folder
      x.referenceDir = real
    }).groups.find((y) => y.id === id)!
  })

  handle('groups:pickScope', async (id: string): Promise<Group> => {
    const g = groupOf(id)
    if (!g.referenceDir) throw new Error('Choose the scope folder first')
    const realRoot = realpathSync(g.referenceDir)
    const r = await dialog.showOpenDialog(ctx.win!, { title: 'Add scope files (feature file, task files...)', defaultPath: realRoot, properties: ['openFile', 'multiSelections'], filters: [{ name: 'Markdown', extensions: ['md'] }] })
    if (r.canceled || r.filePaths.length === 0) return g
    const rels: string[] = []
    const refused: string[] = []
    for (const f of r.filePaths) {
      const real = safeReal(f)
      if (real && isInside(realRoot, real) && /\.md$/i.test(real)) rels.push(real.slice(realRoot.length + 1).split(sep).join('/'))
      else refused.push(f.split('/').pop() ?? f)
    }
    if (rels.length === 0) throw new Error(`Those files are not .md files inside the scope folder: ${refused.join(', ')}`)
    return ctx.store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      x.scopeEntries = [...new Set([...(x.scopeEntries ?? []), ...rels])]
    }).groups.find((y) => y.id === id)!
  })

  handle('groups:removeScopeEntry', (id: string, rel: string): Group => {
    groupOf(id)
    return ctx.store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      x.scopeEntries = (x.scopeEntries ?? []).filter((e) => e !== rel)
      if (!x.scopeEntries.length) delete x.scopeEntries
    }).groups.find((y) => y.id === id)!
  })

  handle('groups:importScope', (id: string): ImportResult => {
    const g = groupOf(id)
    if (!g.referenceDir) throw new Error('Choose the scope folder first')
    if (!g.scopeEntries?.length) throw new Error('Add at least one scope file first')
    return importScope({ referenceDir: g.referenceDir, entries: g.scopeEntries, groupDir: groupFolder(g), groupName: g.name })
  })

  handle('groups:scopeStatus', (id: string): ScopeStatus | null => {
    const g = groupOf(id)
    return scopeStatus({ referenceDir: g.referenceDir, groupDir: groupFolder(g) })
  })

  // The text for a handoff button. Built here from the group's config (folder, roles); the renderer only puts it in a session's
  // input box (never sends it) and only for a member that is open.
  handle('groups:prompt', (id: string, action: string, fromWorktreePath: string, toWorktreePath?: string): GroupPromptResult => {
    const g = groupOf(id)
    if (!isPromptAction(action)) throw new Error('Unknown action')
    const from = g.members.find((m) => m.worktreePath === fromWorktreePath)
    if (!from) throw new Error('The current worktree is not a member of this group')
    let to = from
    if (OTHER_ACTIONS.includes(action)) {
      const t = g.members.find((m) => m.worktreePath === toWorktreePath)
      if (!t || t === from) throw new Error('Choose another member of the group')
      to = t
    }
    return { text: buildGroupPrompt({ action, dir: groupFolder(g), groupName: g.name, fromRole: from.role, toRole: to.role }), target: to }
  })

  // "Keep the ADRs": the one thing meant to outlive a group. The destination is chosen in a native dialog; nothing is overwritten.
  handle('groups:keepAdrs', async (id: string): Promise<{ dir: string; copied: string[]; skipped: string[] } | null> => {
    const g = groupOf(id)
    const r = await dialog.showOpenDialog(ctx.win!, { title: 'Where should the ADRs go?', properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    const dest = realpathSync(r.filePaths[0])
    return { dir: dest, ...copyAdrs(groupFolder(g), dest) }
  })

  handle('groups:open', async (id: string, target: 'finder' | 'editor') => {
    const dir = groupFolder(groupOf(id))
    if (target === 'finder') {
      const err = await shell.openPath(dir)
      if (err) throw new Error(err)
      return
    }
    const bin = await resolveTool(ctx.store.get().settings.editorCmd)
    await (bin ? run(bin, [dir]) : run('open', ['-a', 'Visual Studio Code', dir]))
  })
}
