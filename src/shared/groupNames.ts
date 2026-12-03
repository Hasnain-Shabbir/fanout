/** Memorable default names for new groups ("quiet-harbor"), pure and shared. The user can always type their own. */

const ADJECTIVES = [
  'amber', 'brisk', 'calm', 'clever', 'cobalt', 'coral', 'crisp', 'dapper', 'eager', 'ember', 'fabled', 'gentle', 'golden', 'hazel',
  'indigo', 'jolly', 'keen', 'lively', 'lucid', 'mellow', 'misty', 'nimble', 'noble', 'olive', 'plucky', 'quiet', 'radiant', 'rustic',
  'sable', 'silver', 'snowy', 'steady', 'sunny', 'swift', 'tidy', 'vivid', 'warm', 'wild', 'witty', 'zesty'
] as const

const NOUNS = [
  'anchor', 'aurora', 'beacon', 'birch', 'bridge', 'brook', 'canyon', 'cedar', 'comet', 'compass', 'delta', 'dune', 'falcon', 'fern',
  'fjord', 'forge', 'glacier', 'grove', 'harbor', 'heron', 'island', 'juniper', 'lantern', 'lagoon', 'meadow', 'otter', 'pine', 'planet',
  'quartz', 'raven', 'reef', 'ridge', 'river', 'sparrow', 'summit', 'thicket', 'tundra', 'valley', 'willow', 'yarrow'
] as const

export const GROUP_NAME_COMBINATIONS = ADJECTIVES.length * NOUNS.length

/** A name not in `taken` (compared case-insensitively). `rand` is injectable for tests. Falls back to a numeric suffix if the space is used up. */
export function generateGroupName(taken: readonly string[], rand: () => number = Math.random): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()))
  const pick = <T,>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rand() * list.length))]
  for (let i = 0; i < 50; i++) {
    const n = `${pick(ADJECTIVES)}-${pick(NOUNS)}`
    if (!used.has(n)) return n
  }
  const base = `${pick(ADJECTIVES)}-${pick(NOUNS)}`
  for (let k = 2; ; k++) if (!used.has(`${base}-${k}`)) return `${base}-${k}`
}
