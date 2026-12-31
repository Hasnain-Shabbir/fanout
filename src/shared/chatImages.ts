/** Images attached to a chat message. Pure: main validates with this, the renderer uses the same limits. */

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const
export type ImageType = (typeof IMAGE_TYPES)[number]

export interface ChatImage {
  mediaType: ImageType
  /** Base64, without a `data:` prefix. */
  data: string
}

export const MAX_IMAGES = 5
/** The API's per-image limit, in decoded bytes. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const imageSrc = (i: ChatImage): string => `data:${i.mediaType};base64,${i.data}`

export const decodedBytes = (data: string): number => Math.floor((data.length * 3) / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)

// The first base64 characters of each format's magic bytes.
const SIGNATURE: Record<ImageType, RegExp> = { 'image/png': /^iVBORw0KGgo/, 'image/jpeg': /^\/9j\//, 'image/gif': /^R0lGOD/, 'image/webp': /^UklGR/ }

/** Returns clean copies, or throws with a message fit for the user. */
export function validateImages(v: unknown): ChatImage[] {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > MAX_IMAGES) throw new Error(`Attach at most ${MAX_IMAGES} images`)
  return v.map((x: ChatImage) => {
    const signature = SIGNATURE[x?.mediaType]
    if (!signature || typeof x.data !== 'string') throw new Error('Images must be PNG, JPEG, GIF or WebP')
    if (decodedBytes(x.data) > MAX_IMAGE_BYTES) throw new Error('An image is larger than 5 MB')
    if (!signature.test(x.data) || !/^[A-Za-z0-9+/]+={0,2}$/.test(x.data)) throw new Error('An image could not be read')
    return { mediaType: x.mediaType, data: x.data }
  })
}
