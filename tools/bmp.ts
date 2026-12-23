// The loose images of the game (RECURSOS/BMPS/SYSTEM/MISC, BRIEFING): 8-bit BMP files,
// uncompressed or RLE8.

export interface Picture {
  width: number
  height: number
  rgba: Uint8Array
}

export function readBmp(bytes: Uint8Array, name: string): Picture {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const offset = view.getUint32(10, true)
  const header = view.getUint32(14, true)
  const width = view.getInt32(18, true)
  const height = view.getInt32(22, true)
  const bpp = view.getUint16(28, true)
  const compression = view.getUint32(30, true)
  if (bytes[0] !== 0x42 || bytes[1] !== 0x4d || bpp !== 8 || height <= 0)
    throw new Error(`${name}: not an 8-bit BMP`)
  // The file's palette is BGR0.
  const palette = new Uint8Array(256 * 3)
  for (let i = 0; i < 256 && 14 + header + 4 * i + 3 < offset; i++) {
    const at = 14 + header + 4 * i
    palette.set([bytes[at + 2]!, bytes[at + 1]!, bytes[at]!], 3 * i)
  }
  if (compression > 1) throw new Error(`${name}: compression ${compression}`)
  const stride = (width + 3) & ~3
  const pixels = compression === 1 ? unpackRle8(bytes.subarray(offset), width, height) : null
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    // Rows go from the bottom up.
    const row = (height - 1 - y) * (pixels ? width : stride)
    for (let x = 0; x < width; x++) {
      const index = pixels ? pixels[row + x]! : bytes[offset + row + x]!
      rgba.set(palette.subarray(3 * index, 3 * index + 3), 4 * (y * width + x))
      rgba[4 * (y * width + x) + 3] = 255
    }
  }
  return { width, height, rgba }
}

/** Windows' RLE8: the palette indices, bottom row first and without padding. */
function unpackRle8(data: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  let x = 0
  let y = 0
  const put = (index: number) => {
    if (x < width && y < height) out[y * width + x] = index
    x++
  }
  for (let i = 0; i + 1 < data.length;) {
    const count = data[i]!
    const value = data[i + 1]!
    i += 2
    if (count > 0) {
      for (let n = 0; n < count; n++) put(value)
    } else if (value === 0) {
      x = 0
      y++
    } else if (value === 1) {
      break
    } else if (value === 2) {
      x += data[i]!
      y += data[i + 1]!
      i += 2
    } else {
      // `value` literal indices, padded to an even number of bytes.
      for (let n = 0; n < value; n++) put(data[i + n]!)
      i += value + (value & 1)
    }
  }
  return out
}
