/** Where releases live. Fixed here: the link the app opens is never taken from a server response. */
export const RELEASES_URL = 'https://github.com/Hasnain-Shabbir/fanout/releases'
export const LATEST_RELEASE_API = 'https://api.github.com/repos/Hasnain-Shabbir/fanout/releases/latest'

export type Semver = readonly [number, number, number]

/** `1.2.3` or `v1.2.3` only. Pre-release and build suffixes are rejected (the "latest" release is never a pre-release). */
export function parseVersion(text: string): Semver | null {
  const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(text.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

export const ISSUES_URL = 'https://github.com/Hasnain-Shabbir/fanout/issues/new/choose'
