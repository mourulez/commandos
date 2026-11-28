import { inflateSync } from 'node:zlib'
import { describe, it, expect } from 'vitest'

import { encodePng } from '../png.ts'

/** Decodes the encoder's own output (single IDAT, RGBA8) to check the round trip. */
function decodePng(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  let p = 8
  let width = 0
  let height = 0
  let idat: Uint8Array = new Uint8Array()
  while (p < png.length) {
    const length = view.getUint32(p)
    const type = new TextDecoder().decode(png.subarray(p + 4, p + 8))
    const data = png.subarray(p + 8, p + 8 + length)
    if (type === 'IHDR') {
      width = view.getUint32(p + 8)
      height = view.getUint32(p + 12)
    }
    if (type === 'IDAT') idat = data
    p += 12 + length
  }
  const raw = inflateSync(idat)
  const stride = width * 4
  const out = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!
      const a = i >= 4 ? out[y * stride + i - 4]! : 0
      const b = y > 0 ? out[(y - 1) * stride + i]! : 0
      const c = i >= 4 && y > 0 ? out[(y - 1) * stride + i - 4]! : 0
      const pa = Math.abs(b - c)
      const pb = Math.abs(a - c)
      const pc = Math.abs(a + b - 2 * c)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      const predictor = [0, a, b, (a + b) >> 1, paeth][filter]!
      out[y * stride + i] = (x + predictor) & 0xff
    }
  }
  return { width, height, rgba: out }
}

describe('encodePng', () => {
  it('round-trips RGBA, alpha included', () => {
    const width = 7
    const height = 5
    const rgba = new Uint8Array(width * height * 4)
    for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 37 + (i >> 3) * 11) & 0xff
    const png = encodePng(rgba, width, height)
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(decodePng(png)).toEqual({ width, height, rgba })
  })

  it('is deterministic', () => {
    const rgba = new Uint8Array(4 * 4 * 4).fill(200)
    expect(encodePng(rgba, 4, 4)).toEqual(encodePng(rgba, 4, 4))
  })
})
