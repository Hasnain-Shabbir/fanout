import { IMAGE_TYPES, MAX_IMAGES, MAX_IMAGE_BYTES, decodedBytes, type ChatImage, type ImageType } from '@shared/chatImages'
import { useCallback, useState } from 'react'

/** Larger images are scaled down: screenshots from a Retina screen often exceed what the API takes. */
const MAX_EDGE = 2000

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('The image could not be read'))
    reader.readAsDataURL(blob)
  })

async function toChatImage(file: File): Promise<ChatImage> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name || 'That file'} is not an image that can be attached`)
  })
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const known = (IMAGE_TYPES as readonly string[]).includes(file.type)
  if (known && scale === 1 && file.size <= MAX_IMAGE_BYTES) return { mediaType: file.type as ImageType, data: await base64(file) }
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  let mediaType: ImageType = 'image/png'
  let data = await base64(await canvas.convertToBlob({ type: mediaType }))
  if (decodedBytes(data) > MAX_IMAGE_BYTES) {
    mediaType = 'image/jpeg'
    data = await base64(await canvas.convertToBlob({ type: mediaType, quality: 0.85 }))
  }
  return { mediaType, data }
}

/** The images waiting to be sent with the next message. Held in memory only. */
export function useAttachments(onError: (e: unknown) => void) {
  const [images, setImages] = useState<ChatImage[]>([])
  const add = useCallback(
    async (files: Iterable<File>) => {
      try {
        const next = await Promise.all([...files].slice(0, MAX_IMAGES).map(toChatImage))
        setImages((now) => {
          if (now.length + next.length > MAX_IMAGES) onError(new Error(`Attach at most ${MAX_IMAGES} images`))
          return [...now, ...next].slice(0, MAX_IMAGES)
        })
      } catch (e) {
        onError(e)
      }
    },
    [onError]
  )
  const remove = useCallback((index: number) => setImages((now) => now.filter((_, i) => i !== index)), [])
  return { images, setImages, add, remove }
}
