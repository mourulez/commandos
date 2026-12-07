import { describe, it, expect } from 'vitest'

import { mirrorBottomStrip, verbFrame, type Frame } from '../frame.ts'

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

describe('verbFrame', () => {
  // A portrait frame 10 wide: a 2-column left border, a 4-column window, a 4-column right side
  // (the bar). Each pixel's red is its column.
  const width = 10
  const rgba = new Uint8Array(width * 3 * 4)
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < width; x++) rgba.set([x, y, 0, 255], (y * width + x) * 4)
  const portrait: Frame = {
    width,
    height: 3,
    rgba,
    window: { x: 2, y: 1, width: 4, height: 1 },
    bar: { x: 7, y: 1, width: 1, height: 1 },
  }
  const out = verbFrame(portrait)
  const columns = (y: number) =>
    Array.from({ length: out.width }, (_, x) => out.rgba[(y * out.width + x) * 4]!)

  it('keeps the left border and the window, and mirrors the border on the right', () => {
    expect(out.width).toBe(8)
    expect(out.height).toBe(3)
    expect(columns(0)).toEqual([0, 1, 2, 3, 4, 5, 1, 0])
    expect(columns(2)).toEqual([0, 1, 2, 3, 4, 5, 1, 0])
  })

  it('keeps the window where it was', () => {
    expect(out.window).toEqual(portrait.window)
  })
})
