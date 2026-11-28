import { describe, it, expect } from 'vitest'

import { placePiece, tilePieces } from '../tileLayout'

const tile = (
  width: number,
  height: number,
  offsetX = 0,
  offsetY = 0,
  flipX = false,
  flipY = false,
) => ({
  width,
  height,
  offsetX,
  offsetY,
  flipX,
  flipY,
})

describe('tilePieces', () => {
  it('crops a sprite once, clipped to its size', () => {
    expect(tilePieces(tile(30, 20, 5, 7), 100, 100, false)).toEqual([
      { srcX: 5, srcY: 7, width: 30, height: 20, dx: 0, dy: 0 },
    ])
    expect(tilePieces(tile(30, 20, 90, 0), 100, 100, false)).toEqual([
      { srcX: 90, srcY: 0, width: 10, height: 20, dx: 0, dy: 0 },
    ])
    expect(tilePieces(tile(30, 20, 100, 0), 100, 100, false)).toEqual([])
  })

  it('measures the crop on the mirrored sprite', () => {
    // Mirrored, the first 32 columns of a 100-wide sprite are its last 32 columns.
    expect(tilePieces(tile(32, 20, 0, 0, true), 100, 50, false)).toEqual([
      { srcX: 68, srcY: 0, width: 32, height: 20, dx: 0, dy: 0 },
    ])
    expect(tilePieces(tile(30, 20, 10, 5, false, true), 100, 50, false)).toEqual([
      { srcX: 10, srcY: 25, width: 30, height: 20, dx: 0, dy: 0 },
    ])
  })

  it('tiles a texture over a bigger rectangle, starting at offset mod size', () => {
    // 128×128 texture, 200×140 rectangle starting at (300, 10) → (44, 10) in the texture.
    const pieces = tilePieces(tile(200, 140, 300, 10), 128, 128, true)
    expect(pieces).toEqual([
      { srcX: 44, srcY: 10, width: 84, height: 118, dx: 0, dy: 0 },
      { srcX: 0, srcY: 10, width: 116, height: 118, dx: 84, dy: 0 },
      { srcX: 44, srcY: 0, width: 84, height: 22, dx: 0, dy: 118 },
      { srcX: 0, srcY: 0, width: 116, height: 22, dx: 84, dy: 118 },
    ])
    // The pieces cover the rectangle exactly.
    expect(pieces.reduce((area, p) => area + p.width * p.height, 0)).toBe(200 * 140)
  })

  it('tiles the mirrored texture when the tile is mirrored', () => {
    // Mirrored 128-wide texture from column 44: the original columns 0..84, then 12..128.
    expect(tilePieces(tile(200, 10, 300, 0, true), 128, 128, true)).toEqual([
      { srcX: 0, srcY: 0, width: 84, height: 10, dx: 0, dy: 0 },
      { srcX: 12, srcY: 0, width: 116, height: 10, dx: 84, dy: 0 },
    ])
  })

  it('handles negative offsets when tiling', () => {
    expect(tilePieces(tile(10, 10, -3, 0), 8, 16, true)[0]).toMatchObject({ srcX: 5, width: 3 })
  })
})

describe('placePiece', () => {
  const piece = { srcX: 0, srcY: 0, width: 30, height: 10, dx: 10, dy: 5 }

  it('keeps the offset without TRANSF', () => {
    expect(placePiece(piece, { flipX: false, flipY: false })).toEqual({
      x: 10,
      y: 5,
      scaleX: 1,
      scaleY: 1,
    })
  })

  it('draws a mirrored piece from its far edge, over the same area', () => {
    // The piece covers 10..40 × 5..15 either way; with scale -1 it is anchored at 40 and 15.
    expect(placePiece(piece, { flipX: true, flipY: true })).toEqual({
      x: 40,
      y: 15,
      scaleX: -1,
      scaleY: -1,
    })
  })
})
