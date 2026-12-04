import { LATEST_RELEASE_API, isNewer, parseVersion } from '../../shared/version'

export type UpdateResult = { status: 'available'; latest: string } | { status: 'current'; latest: string } | { status: 'error'; error: string }

const MAX_BODY = 1024 * 1024
type Fetch = (url: string, init: RequestInit) => Promise<Response>

/**
 * The app's only network request: one GET for the latest release tag. No cookies, no identifiers, no auth header, no
 * redirects, short timeout, bounded body. It reads `tag_name` and nothing else; it never downloads or runs anything.
 */
export async function checkForUpdate(current: string, doFetch: Fetch = fetch): Promise<UpdateResult> {
  try {
    const res = await doFetch(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Fanout-update-check' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    })
    if (!res.ok) return { status: 'error', error: `GitHub answered ${res.status}` }
    if (Number(res.headers.get('content-length') ?? 0) > MAX_BODY) return { status: 'error', error: 'The answer was unexpectedly large' }
    const text = await res.text()
    if (text.length > MAX_BODY) return { status: 'error', error: 'The answer was unexpectedly large' }
    const tag = (JSON.parse(text) as { tag_name?: unknown }).tag_name
    if (typeof tag !== 'string' || !parseVersion(tag)) return { status: 'error', error: 'Could not read the latest version' }
    return { status: isNewer(tag, current) ? 'available' : 'current', latest: tag.replace(/^v/, '') }
  } catch (e) {
    return { status: 'error', error: e instanceof Error ? e.message : 'Network error' }
  }
}
