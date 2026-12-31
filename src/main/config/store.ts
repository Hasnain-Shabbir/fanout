import { sanitizeAllow } from '../../shared/chatAllow'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { sanitizeSpaces } from '../../shared/spaces'
import { sanitizeSettings } from '../../shared/settingsValidation'
import { GROUP_SLUG_RE } from '../../shared/groupTemplates'
import { sanitizeLastSession, sanitizeWorkspaces } from '../../shared/workspaces'
import { sanitizeReviewed } from '../../shared/review'
import { DEFAULT_SETTINGS, type Config, type Group } from '../../shared/types'
import { sanitizeSavedFlows } from '../../shared/flows'

export function defaultConfig(): Config {
  return { schemaVersion: 1, projects: [], spaces: [], groups: [], workspaces: [], ui: { collapsed: {}, sidebarHidden: false }, settings: { ...DEFAULT_SETTINGS } }
}

function isGroup(g: unknown): g is Group {
  const x = g as Partial<Group> | null
  return !!x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.slug === 'string' && GROUP_SLUG_RE.test(x.slug) && Array.isArray(x.members) && typeof x.createdAt === 'number'
}

/** Merge unknown/partial JSON onto defaults so older or hand-edited files still load. */
function normalize(raw: unknown): Config {
  const d = defaultConfig()
  if (!raw || typeof raw !== 'object') throw new Error('config is not an object')
  const r = raw as Partial<Config>
  if (r.schemaVersion !== 1) throw new Error(`unsupported schemaVersion ${String(r.schemaVersion)}`)
  const spaces = sanitizeSpaces(r.spaces)
  const projects = Array.isArray(r.projects) ? r.projects.filter((p) => p && typeof p.id === 'string' && typeof p.repoPath === 'string') : d.projects
  for (const p of projects) if (p.spaceId !== undefined && !spaces.some((s) => s.id === p.spaceId)) delete p.spaceId
  return {
    schemaVersion: 1,
    projects: projects.map((p) => (p.chatAllow === undefined ? p : { ...p, chatAllow: sanitizeAllow(p.chatAllow) })),
    spaces,
    groups: Array.isArray(r.groups) ? r.groups.filter(isGroup) : d.groups,
    workspaces: sanitizeWorkspaces(r.workspaces),
    ...(r.reviewed === undefined ? {} : { reviewed: sanitizeReviewed(r.reviewed) }),
    ...(r.flows === undefined ? {} : { flows: sanitizeSavedFlows(r.flows) }),
    ...(r.lastSession === undefined ? {} : { lastSession: sanitizeLastSession(r.lastSession) }),
    // Additive fields fall back to defaults here, so no schema bump is needed for them.
    ui: {
      collapsed: { ...(r.ui?.collapsed ?? {}) },
      sidebarHidden: r.ui?.sidebarHidden === true,
      ...(spaces.some((s) => s.id === r.ui?.activeSpace) ? { activeSpace: r.ui!.activeSpace } : {}),
      ...(typeof r.ui?.updateCheckedAt === 'number' && Number.isFinite(r.ui.updateCheckedAt) ? { updateCheckedAt: r.ui.updateCheckedAt } : {})
    },
    // Hand-edited garbage falls back per field (and numbers are clamped) instead of reaching the app.
    settings: sanitizeSettings(r.settings ?? {}, d.settings).value
  }
}

export class ConfigStore {
  private config: Config
  private file: string
  /** Set when a corrupt config was moved aside on load (surfaced to the UI). */
  loadWarning?: string

  constructor(dir: string) {
    this.file = join(dir, 'config.json')
    mkdirSync(dir, { recursive: true })
    this.config = this.load()
  }

  private load(): Config {
    if (!existsSync(this.file)) return defaultConfig()
    try {
      return normalize(JSON.parse(readFileSync(this.file, 'utf8')))
    } catch (e) {
      const backup = `${this.file}.corrupt-${Date.now()}`
      try {
        renameSync(this.file, backup)
      } catch {
        /* best effort */
      }
      this.loadWarning = `Config was unreadable (${(e as Error).message}); backed up to ${backup} and reset.`
      return defaultConfig()
    }
  }

  get(): Config {
    return this.config
  }

  /** Atomic write: temp file + rename. */
  update(mutator: (c: Config) => void): Config {
    mutator(this.config)
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp-${process.pid}`
    writeFileSync(tmp, JSON.stringify(this.config, null, 2) + '\n')
    renameSync(tmp, this.file)
    return this.config
  }
}
