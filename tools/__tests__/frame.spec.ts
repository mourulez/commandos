import { describe, it, expect } from 'vitest'

import { mirrorBottomStrip, type Frame } from '../frame.ts'

/** A 1-pixel-wide frame whose pixels are their row number (in the red channel). */
function column(height: number): Uint8Array {
  const rgba = new Uint8Array(height * 4)
  for (let y = 0; y < height; y++) rgba.set([y, 0, 0, 255], y * 4)
  return rgba
}

describe('mirrorBottomStrip', () => {
  // MARC0000: a 1-row top, the 38-row window from row 1, a 5-row bottom (rows 39–43).
  const frame: Frame = {
    width: 1,
    height: 44,
    rgba: column(44),
    window: { x: 0, y: 1, width: 1, height: 38 },
    bar: { x: 0, y: 2, width: 1, height: 37 },
  }
  const out = mirrorBottomStrip(frame)
  const rowsOf = (f: Frame) => Array.from({ length: f.height }, (_, y) => f.rgba[y * 4]!)

  it('puts the bottom strip, flipped, in place of the top', () => {
    expect(out.height).toBe(48)
    expect(rowsOf(out).slice(0, 5)).toEqual([43, 42, 41, 40, 39])
    expect(rowsOf(out).slice(5, 43)).toEqual(Array.from({ length: 38 }, (_, i) => i + 1))
    expect(rowsOf(out).slice(43)).toEqual([39, 40, 41, 42, 43])
  })

  it('moves the window and the bar down with it', () => {
    expect(out.window).toEqual({ x: 0, y: 5, width: 1, height: 38 })
    expect(out.bar).toEqual({ x: 0, y: 6, width: 1, height: 37 })
  })

  it('is symmetric about the window', () => {
    const rows = rowsOf(out)
    expect(rows.slice(0, 5)).toEqual(rows.slice(43).reverse())
  })
})
