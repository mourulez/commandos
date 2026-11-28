// WAD: palettes + 8-bit images of a map (binary, little-endian).
// Port of source-data/verificacion/wad_referencia.py; the equivalence test compares both.

import { FormatError } from './text.ts'

const HEADER_SIZE = 400
const PALETTE_SIZE = 525 // 256 × u16 RGB565 + 13 unknown bytes
const IMAGE_HEADER_SIZE = 64
/** Alpha for `FE` runs. The reference decoder uses 128; the tutorial masks mark them grey 127. */
export const SEMI_TRANSPARENT_ALPHA = 128

export type WadImageKind = 'RLE' | 'BMP'

export interface WadImage {
  /** Name as stored, e.g. `ARBO0001.RLE` or `-RUINA07.RLE`. */
  name: string
  kind: WadImageKind
  width: number
  height: number
  /** Two unknown u32 (the first is 3 in RLE images; garbage in BMP). */
  unknown1: number
  unknown2: number
  bpp: number
  /** 0-based index into `WadFile.palettes`. */
  paletteId: number
  /** Raw pixel bytes (RLE codes or BMP rows of `width + 2`). */
  pixels: Uint8Array
  /** RLE only: start of each row inside `pixels`. */
  rowOffsets?: Uint32Array
}

export interface WadFile {
  /** One entry per palette: 256 colours as packed RGB bytes (768 bytes). */
  palettes: Uint8Array[]
  images: WadImage[]
}

/** RGB565 → 8-bit RGB, with the same integer rounding as the reference decoder. */
export function rgb565(value: number): [number, number, number] {
  const r = (value >> 11) & 31
  const g = (value >> 5) & 63
  const b = value & 31
  return [Math.floor((r * 255) / 31), Math.floor((g * 255) / 63), Math.floor((b * 255) / 31)]
}

function readName(bytes: Uint8Array, offset: number): string {
  let end = offset
  while (end < offset + 32 && bytes[end] !== 0) end++
  return new TextDecoder('latin1').decode(bytes.subarray(offset, end))
}

export function parseWad(bytes: Uint8Array): WadFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const need = (offset: number, size: number, what: string) => {
    if (offset + size > bytes.length)
      throw new FormatError('WAD', `file ends inside ${what} at ${offset}`)
  }

  let p = HEADER_SIZE
  need(p, 4, 'palette count')
  const paletteCount = view.getUint32(p, true)
  p += 4
  const palettes: Uint8Array[] = []
  for (let i = 0; i < paletteCount; i++) {
    need(p, PALETTE_SIZE, `palette ${i}`)
    const colors = new Uint8Array(256 * 3)
    for (let k = 0; k < 256; k++) colors.set(rgb565(view.getUint16(p + 2 * k, true)), k * 3)
    palettes.push(colors)
    p += PALETTE_SIZE
  }

  need(p, 4, 'image count')
  const imageCount = view.getUint32(p, true)
  p += 4
  const images: WadImage[] = []
  for (let i = 0; i < imageCount; i++) {
    need(p, IMAGE_HEADER_SIZE, `image header ${i}`)
    const name = readName(bytes, p)
    const size = Number(view.getBigUint64(p + 32, true))
    const unknown1 = view.getUint32(p + 40, true)
    const unknown2 = view.getInt32(p + 44, true)
    const height = view.getUint32(p + 48, true) // height comes first
    const width = view.getUint32(p + 52, true)
    const bpp = view.getUint16(p + 56, true)
    let q = p + IMAGE_HEADER_SIZE
    need(q, size, `pixels of ${name}`)
    const pixels = bytes.slice(q, q + size)
    q += size

    const kind: WadImageKind = name.toUpperCase().endsWith('.RLE') ? 'RLE' : 'BMP'
    let rowOffsets: Uint32Array | undefined
    if (kind === 'RLE') {
      // u32 block size (counted from the name field), 4-byte name, u32 width, u32 height, offsets.
      need(q, 16 + 4 * height, `row table of ${name}`)
      const blockSize = view.getUint32(q, true)
      rowOffsets = new Uint32Array(height)
      for (let y = 0; y < height; y++) rowOffsets[y] = view.getUint32(q + 16 + 4 * y, true)
      q += 4 + blockSize
    }
    need(q, 4, `palette id of ${name}`)
    const paletteId = view.getUint32(q, true)
    q += 4
    if (paletteId >= palettes.length) {
      throw new FormatError(
        'WAD',
        `${name} uses palette ${paletteId}, only ${palettes.length} exist`,
      )
    }
    images.push({
      name,
      kind,
      width,
      height,
      unknown1,
      unknown2,
      bpp,
      paletteId,
      pixels,
      rowOffsets,
    })
    p = q
  }

  if (p !== bytes.length)
    throw new FormatError('WAD', `${bytes.length - p} bytes left after the last image`)
  return { palettes, images }
}

/** Decodes an image to straight (non-premultiplied) RGBA, `width × height × 4` bytes. */
export function decodeWadImage(image: WadImage, palette: Uint8Array): Uint8Array {
  const { width: w, height: h, pixels: data } = image
  const out = new Uint8Array(w * h * 4)
  const put = (x: number, y: number, index: number, alpha: number) => {
    if (x >= w) return
    const o = (y * w + x) * 4
    out[o] = palette[index * 3]!
    out[o + 1] = palette[index * 3 + 1]!
    out[o + 2] = palette[index * 3 + 2]!
    out[o + 3] = alpha
  }

  if (image.kind === 'BMP') {
    // Each row repeats its first 2 pixels at the end: take only the first `width`.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) put(x, y, data[y * (w + 2) + x]!, 255)
    }
    return out
  }

  const offsets = image.rowOffsets!
  for (let y = 0; y < h; y++) {
    let i = offsets[y]!
    let x = 0
    while (x < w && i < data.length) {
      const code = data[i]!
      if (code === 0xff) {
        x += data[i + 1]!
        i += 2
      } else if (code === 0xfe) {
        const n = data[i + 1]!
        for (let k = 0; k < n; k++) put(x + k, y, data[i + 2 + k]!, SEMI_TRANSPARENT_ALPHA)
        x += n
        i += 2 + n
      } else {
        for (let k = 0; k < code; k++) put(x + k, y, data[i + 1 + k]!, 255)
        x += code
        i += 1 + code
      }
    }
  }
  return out
}
