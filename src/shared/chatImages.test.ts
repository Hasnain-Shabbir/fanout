import { describe, expect, it } from 'vitest'
import { MAX_IMAGES, MAX_IMAGE_BYTES, decodedBytes, validateImages } from './chatImages'

const png = { mediaType: 'image/png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString('base64') }

describe('validateImages', () => {
  it('accepts nothing and a real image, dropping extra fields', () => {
    expect(validateImages(undefined)).toEqual([])
    expect(validateImages([{ ...png, path: '/etc/passwd' }])).toEqual([png])
  })
  it('refuses other types, wrong content, too many and too large', () => {
    expect(() => validateImages([{ ...png, mediaType: 'image/svg+xml' }])).toThrow(/PNG/)
    expect(() => validateImages([{ ...png, mediaType: 'image/jpeg' }])).toThrow(/read/)
    expect(() => validateImages([{ ...png, data: png.data + '"' }])).toThrow(/read/)
    expect(() => validateImages(Array(MAX_IMAGES + 1).fill(png))).toThrow(/at most/)
    expect(() => validateImages([{ ...png, data: png.data + 'A'.repeat(MAX_IMAGE_BYTES * 2) }])).toThrow(/5 MB/)
  })
  it('counts decoded bytes', () => {
    expect(decodedBytes(png.data)).toBe(10)
  })
})
