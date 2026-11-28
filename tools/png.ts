// Minimal PNG encoder (8-bit RGBA, no interlace). Deterministic, so regenerated assets diff cleanly.

import { crc32, deflateSync } from 'node:zlib'

const SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  const typeAndData = out.subarray(4, 8 + data.length)
  typeAndData.set(new TextEncoder().encode(type), 0)
  typeAndData.set(data, 4)
  view.setUint32(8 + data.length, crc32(typeAndData))
  return out
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Filters each row with the type (0–4) that minimises the sum of absolute values. */
function filterRows(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4
  const out = new Uint8Array(height * (stride + 1))
  const candidate = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const row = rgba.subarray(y * stride, (y + 1) * stride)
    const prev = y > 0 ? rgba.subarray((y - 1) * stride, y * stride) : new Uint8Array(stride)
    let bestScore = Infinity
    for (let type = 0; type <= 4; type++) {
      let score = 0
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? row[i - 4]! : 0
        const b = prev[i]!
        const c = i >= 4 ? prev[i - 4]! : 0
        const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][type]!
        const v = (row[i]! - predictor) & 0xff
        candidate[i] = v
        score += v < 128 ? v : 256 - v
      }
      if (score < bestScore) {
        bestScore = score
        out[y * (stride + 1)] = type
        out.set(candidate, y * (stride + 1) + 1)
      }
    }
  }
  return out
}

export function encodePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  if (rgba.length !== width * height * 4)
    throw new Error(`PNG: expected ${width}×${height}×4 bytes`)
  const ihdr = new Uint8Array(13)
  const view = new DataView(ihdr.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  ihdr.set([8, 6, 0, 0, 0], 8) // 8 bits, RGBA, deflate, adaptive filtering, no interlace
  const idat = deflateSync(filterRows(rgba, width, height), { level: 9 })
  const parts = [
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array()),
  ]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const part of parts) {
    out.set(part, o)
    o += part.length
  }
  return out
}
