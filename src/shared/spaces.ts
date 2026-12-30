import { validateAccountName } from './accounts'

/** A space keeps one side of your life together: its own projects, one Claude login and its own screen. */
export interface Space {
  id: string
  name: string
  /** Index into the UI's tint palette. */
  color: number
  /** Small PNG as a data URL; absent = the first letter of the name. */
  picture?: string
  /** Name of a `Settings.claudeAccounts` entry. Absent = the default login. Overrides the project's own account. */
  account?: string
}

export const MAX_SPACES = 12
export const SPACE_COLORS = 6
export const MAX_PICTURE_CHARS = 200_000
const MAX_NAME = 30
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/
const PICTURE_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/

export interface SpaceInput {
  name: string
  color: number
  picture: string | null
  account: string | null
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export const isPicture = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_PICTURE_CHARS && PICTURE_RE.test(v)

export function validateSpace(v: unknown): Result<Omit<Space, 'id'>> {
  const s = (v ?? {}) as Partial<SpaceInput>
  const name = typeof s.name === 'string' ? s.name.trim() : ''
  if (!name || name.length > MAX_NAME || CONTROL.test(name)) return { ok: false, error: `A space needs a name of at most ${MAX_NAME} characters` }
  const color = Number.isInteger(s.color) && s.color! >= 0 && s.color! < SPACE_COLORS ? s.color! : 0
  const out: Omit<Space, 'id'> = { name, color }
  if (s.picture) {
    if (!isPicture(s.picture)) return { ok: false, error: 'That picture cannot be used as a logo' }
    out.picture = s.picture
  }
  if (s.account) {
    const a = validateAccountName(s.account)
    if (!a.ok) return a
    out.account = a.value
  }
  return { ok: true, value: out }
}

/** Keeps what is usable from a stored (possibly hand-edited) list. */
export function sanitizeSpaces(v: unknown): Space[] {
  if (!Array.isArray(v)) return []
  const out: Space[] = []
  for (const raw of v as Partial<Space>[]) {
    const id = typeof raw?.id === 'string' ? raw.id : ''
    if (!id || out.some((s) => s.id === id)) continue
    // A bad picture only loses the picture, not the space.
    const r = validateSpace({ ...raw, picture: isPicture(raw.picture) ? raw.picture : null })
    if (r.ok) out.push({ id, ...r.value })
  }
  return out.slice(0, MAX_SPACES)
}

type Placed = { spaceId?: string; account?: string }

export const spaceOf = (spaces: Space[], project: Placed | undefined): Space | undefined => spaces.find((s) => s.id === project?.spaceId)

/** How a notification names a project: with its space, so you know which side is asking. */
export function projectLabel(spaces: Space[], project: Placed & { name: string }): string {
  const space = spaceOf(spaces, project)
  return space ? `${space.name} / ${project.name}` : project.name
}

/** The account a project signs in with: its space decides; a project outside any space keeps its own choice. */
export function accountName(spaces: Space[], project: Placed): string | undefined {
  const space = spaceOf(spaces, project)
  return space ? space.account : project.account
}

/** Projects the sidebar lists: all of them in the "All" view (`view` null). */
export const inView = <P extends Placed>(projects: P[], view: string | null): P[] => (view ? projects.filter((p) => p.spaceId === view) : projects)
