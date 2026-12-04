/**
 * What the main process trusts: only the renderer page this app loads itself. Pure (no Electron) so it is unit-tested.
 * Dev: the Vite server's origin (compared as a parsed origin, so `http://localhost.evil.com` never matches a
 * `startsWith('http://localhost')` check). Packaged: our own `renderer/index.html` on disk.
 */
export function isAppUrl(url: string, devUrl?: string): boolean {
  try {
    const u = new URL(url)
    if (devUrl) return u.origin === new URL(devUrl).origin
    return u.protocol === 'file:' && u.pathname.endsWith('/renderer/index.html')
  } catch {
    return false
  }
}

/** The only web permission the renderer needs: writing to the clipboard from the copy buttons. Everything else is denied. */
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write'])
export const isAllowedPermission = (permission: string): boolean => ALLOWED_PERMISSIONS.has(permission)
