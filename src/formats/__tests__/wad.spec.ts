import { describe, it, expect } from 'vitest'

import { decodeWadImage, parseWad, rgb565, SEMI_TRANSPARENT_ALPHA } from '../wad'

/** Builds a tiny WAD by hand: one palette, then the given images. */
function buildWad(
  images: { name: string; w: number; h: number; pixels: number[]; rows?: number[] }[],
) {
  const parts: number[] = []
  const u8 = (...v: number[]) => parts.push(...v)
  const u16 = (v: number) => u8(v & 0xff, (v >> 8) & 0xff)
  const u32 = (v: number) => u8(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff)

  u8(...Array.from({ length: 400 }, () => 0)) // header
  u32(1)
  for (let k = 0; k < 256; k++) u16(k === 1 ? 0xf800 : k === 2 ? 0x07e0 : k === 3 ? 0x001f : 0) // red, green, blue
  u8(...Array.from({ length: 13 }, () => 0))
  u32(images.length)
  for (const img of images) {
    const name = Array.from({ length: 32 }, () => 0)
    for (let i = 0; i < img.name.length; i++) name[i] = img.name.charCodeAt(i)
    u8(...name)
    u32(img.pixels.length)
    u32(0) // u64 high half
    u32(3)
    u32(0)
    u32(img.h) // height first
    u32(img.w)
    u16(8)
    u16(0)
    u16(0)
    u16(0)
    u8(...img.pixels)
    if (img.rows) {
      u32(12 + 4 * img.h) // block size, counted from the name field
      u8(0x61, 0x62, 0x63, 0x64)
      u32(img.w)
      u32(img.h)
      for (const offset of img.rows) u32(offset)
    }
    u32(0) // palette id
  }
  return Uint8Array.from(parts)
}

const pixel = (rgba: Uint8Array, w: number, x: number, y: number) =>
  Array.from(rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4))

describe('rgb565', () => {
  it('expands with the reference rounding', () => {
    expect(rgb565(0xffff)).toEqual([255, 255, 255])
    expect(rgb565(0xf800)).toEqual([255, 0, 0])
    expect(rgb565(0b00001_000001_00001)).toEqual([8, 4, 8])
  })
})

describe('parseWad / decodeWadImage', () => {
  it('decodes BMP rows ignoring the 2 repeated pixels and the trailing byte', () => {
    // 3×2: each row is 3 pixels + 2 repeated, then 1 extra byte.
    const wad = parseWad(
      buildWad([{ name: 'T.BMP', w: 3, h: 2, pixels: [1, 2, 3, 1, 2, 3, 2, 1, 3, 2, 0] }]),
    )
    const [image] = wad.images
    expect(image).toMatchObject({ name: 'T.BMP', kind: 'BMP', width: 3, height: 2, paletteId: 0 })
    const rgba = decodeWadImage(image!, wad.palettes[0]!)
    expect(pixel(rgba, 3, 0, 0)).toEqual([255, 0, 0, 255])
    expect(pixel(rgba, 3, 2, 0)).toEqual([0, 0, 255, 255])
    expect(pixel(rgba, 3, 0, 1)).toEqual([0, 0, 255, 255])
    expect(pixel(rgba, 3, 2, 1)).toEqual([255, 0, 0, 255])
  })

  it('decodes RLE runs: FF transparent, FE semi-transparent, n opaque', () => {
    // Row 0: 1 transparent, 2 semi (red, green), 1 opaque blue. Row 1: 4 opaque.
    const row0 = [0xff, 1, 0xfe, 2, 1, 2, 1, 3]
    const row1 = [4, 1, 1, 2, 2]
    const wad = parseWad(
      buildWad([{ name: 'S.RLE', w: 4, h: 2, pixels: [...row0, ...row1], rows: [0, row0.length] }]),
    )
    const [image] = wad.images
    expect(image?.kind).toBe('RLE')
    const rgba = decodeWadImage(image!, wad.palettes[0]!)
    expect(pixel(rgba, 4, 0, 0)).toEqual([0, 0, 0, 0])
    expect(pixel(rgba, 4, 1, 0)).toEqual([255, 0, 0, SEMI_TRANSPARENT_ALPHA])
    expect(pixel(rgba, 4, 2, 0)).toEqual([0, 255, 0, SEMI_TRANSPARENT_ALPHA])
    expect(pixel(rgba, 4, 3, 0)).toEqual([0, 0, 255, 255])
    expect(pixel(rgba, 4, 3, 1)).toEqual([0, 255, 0, 255])
  })

  it('fails if bytes are left over or the file is truncated', () => {
    const ok = buildWad([{ name: 'T.BMP', w: 1, h: 1, pixels: [1, 1, 1, 0] }])
    expect(() => parseWad(Uint8Array.from([...ok, 0]))).toThrow(/1 bytes left/)
    expect(() => parseWad(ok.subarray(0, ok.length - 2))).toThrow(/file ends/)
  })
})
