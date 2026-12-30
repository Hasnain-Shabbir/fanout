import type { Space } from '@shared/spaces'
import { tintAt } from '../../components/ui/primitives'

/** The space's picture, or its first letter on its colour. */
export function SpaceLogo({ space }: { space: Pick<Space, 'name' | 'color' | 'picture'> }) {
  const tint = tintAt(space.color)
  if (space.picture) return <img className="space-logo" src={space.picture} alt="" />
  return <span className="space-logo" style={{ background: tint.bg, color: tint.fg }}>{[...space.name.trim()][0]?.toUpperCase() ?? '?'}</span>
}
