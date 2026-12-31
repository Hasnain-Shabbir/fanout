/**
 * Reading order for a review, from path names alone so it works for any language: risky files first, then from the data
 * outwards (data, entry points, logic, screens), tests and the rest last. Pure.
 */
export type ReviewGroup = 'first' | 'data' | 'entry' | 'logic' | 'ui' | 'tests' | 'other'

export const REVIEW_GROUPS: readonly { id: ReviewGroup; label: string }[] = [
  { id: 'first', label: 'Check first' },
  { id: 'data', label: 'Data and models' },
  { id: 'entry', label: 'Entry points' },
  { id: 'logic', label: 'Logic' },
  { id: 'ui', label: 'Screens' },
  { id: 'tests', label: 'Tests' },
  { id: 'other', label: 'Docs and other' }
]

const MANIFESTS = /^(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|gemfile(\.lock)?|requirements[\w.-]*\.txt|pyproject\.toml|poetry\.lock|go\.(mod|sum)|cargo\.(toml|lock)|pom\.xml|build\.gradle(\.kts)?|composer\.(json|lock)|mix\.(exs|lock))$/
const CI = /(^|\/)(\.github\/workflows|\.circleci)\/|(^|\/)(\.gitlab-ci\.yml|jenkinsfile|dockerfile|docker-compose[\w.-]*\.ya?ml)$/
const MIGRATION = /(^|\/)migrat(e|ions?)\//
const ACCESS = /(auth|permission|polic(y|ies)|secur|secret|credential|password)/
const TEST = /(^|\/)(tests?|specs?|__tests__|e2e|cypress)\/|[._-](test|spec)\.[a-z0-9]+$|(^|\/)test_[^/]*$/
const DOCS = /\.(md|mdx|rst|adoc|txt)$|(^|\/)(docs?)\//
const DATA = /(^|\/)(models?|entit(y|ies)|schemas?|db|database|repositor(y|ies))(\/|\.[a-z0-9]+$)|\.(sql|prisma)$/
const ENTRY = /(^|\/)(routes?|router|controllers?|api|handlers?|endpoints?|resolvers?|views\.py|urls\.py)(\/|\.|$)/
const UI = /(^|\/)(components?|pages?|screens?|views|templates|layouts?|styles?|renderer|frontend)\/|\.(tsx|jsx|vue|svelte|css|scss|less|html|erb|haml)$/

/** Why a file should be read before the others, or null. */
export function riskOf(path: string): string | null {
  const p = path.toLowerCase()
  if (CI.test(p)) return 'CI'
  if (MANIFESTS.test(p.slice(p.lastIndexOf('/') + 1))) return 'dependencies'
  if (TEST.test(p)) return null
  if (MIGRATION.test(p)) return 'migration'
  if (ACCESS.test(p) && !DOCS.test(p)) return 'access'
  return null
}

export function groupOf(path: string): ReviewGroup {
  const p = path.toLowerCase()
  if (riskOf(p)) return 'first'
  if (TEST.test(p)) return 'tests'
  if (DOCS.test(p)) return 'other'
  if (DATA.test(p)) return 'data'
  if (ENTRY.test(p)) return 'entry'
  if (UI.test(p)) return 'ui'
  return /\.(json|ya?ml|toml|ini|lock|svg|png|jpe?g|gif|ico)$/.test(p) ? 'other' : 'logic'
}

/** Files in reading order (group, then path). Does not drop or add any. */
export function reviewOrder<T extends { path: string }>(files: readonly T[]): (T & { group: ReviewGroup; risk: string | null })[] {
  const rank = new Map(REVIEW_GROUPS.map((g, i) => [g.id, i]))
  return files
    .map((f) => ({ ...f, group: groupOf(f.path), risk: riskOf(f.path) }))
    .sort((a, b) => rank.get(a.group)! - rank.get(b.group)! || a.path.localeCompare(b.path))
}

export const MAX_REVIEW_WORKTREES = 100

/** Review marks as read from config: plain string maps only, newest worktrees kept. */
export function sanitizeReviewed(raw: unknown): Record<string, Record<string, string>> {
  const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  if (!isMap(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw)
      .filter((e): e is [string, Record<string, unknown>] => isMap(e[1]))
      .slice(-MAX_REVIEW_WORKTREES)
      .map(([wt, files]) => [wt, Object.fromEntries(Object.entries(files).filter((f): f is [string, string] => typeof f[1] === 'string'))])
  )
}
