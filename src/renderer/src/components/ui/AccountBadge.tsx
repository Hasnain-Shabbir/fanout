import type { Settings } from '@shared/types'
import { tintFor } from './primitives'

/** Which Claude login this belongs to. Nothing is shown until a second account exists. */
export function AccountBadge({ settings, account }: { settings: Settings; account: string | undefined }) {
  if (settings.claudeAccounts.length === 0) return null
  const tint = account ? tintFor(account) : undefined
  const name = account ?? settings.defaultAccountName
  return (
    <span className="acct" data-testid="account-badge" title={`Claude account: ${name}`} style={tint && { background: tint.bg, color: tint.fg }}>
      {name}
    </span>
  )
}
