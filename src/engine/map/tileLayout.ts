import type { VolTile } from '../../formats/vol.ts'

/** A rectangle of the sprite drawn somewhere inside the tile's destination rectangle. */
export interface TilePiece {
  /** Source rectangle inside the (unmirrored) sprite. */
  srcX: number
  srcY: number
  width: number
  height: number
  /** Top-left corner of the drawn area, relative to the tile's top-left corner. */
  dx: number
  dy: number
}

type TileLayoutInput = Pick<VolTile, 'width' | 'height' | 'offsetX' | 'offsetY'> & {
  flipX: boolean
  flipY: boolean
}

const mod = (v: number, n: number) => ((v % n) + n) % n

/** Cuts the range [offset, offset + length) of an axis of `size` into pieces. */
function spans(offset: number, length: number, size: number, repeat: boolean) {
  if (!repeat) {
    const n = Math.min(length, size - offset)
    return offset < 0 || n <= 0 ? [] : [{ src: offset, n, d: 0 }]
  }
  // Tiled: start at offset mod size and wrap around.
  const out: { src: number; n: number; d: number }[] = []
  for (let d = 0; d < length;) {
    const src = mod(offset + d, size)
    const n = Math.min(size - src, length - d)
    out.push({ src, n, d })
    d += n
  }
  return out
}

/**
 * Splits a tile into pieces of its sprite.
 *
 * TRANSF mirrors the sprite first, and the crop (`offsetX/offsetY`) is measured on the mirrored
 * sprite. Checked on MAPA0000: mirrored RLE tiles with a crop only close their gaps this way.
 * - `repeat` (BMP ground textures): the rectangle may be bigger than the texture, so it is tiled
 *   starting at `(offsetX mod width, offsetY mod height)`.
 * - otherwise (RLE sprites): a single crop, clipped to the sprite.
 */
export function tilePieces(
  tile: TileLayoutInput,
  textureWidth: number,
  textureHeight: number,
  repeat: boolean,
): TilePiece[] {
  if (tile.width <= 0 || tile.height <= 0 || textureWidth <= 0 || textureHeight <= 0) return []

  const pieces: TilePiece[] = []
  for (const y of spans(tile.offsetY, tile.height, textureHeight, repeat)) {
    for (const x of spans(tile.offsetX, tile.width, textureWidth, repeat)) {
      pieces.push({
        // A span of the mirrored sprite is the mirrored span of the original one.
        srcX: tile.flipX ? textureWidth - x.src - x.n : x.src,
        srcY: tile.flipY ? textureHeight - y.src - y.n : y.src,
        width: x.n,
        height: y.n,
        dx: x.d,
        dy: y.d,
      })
    }
  }
  return pieces
}

/** Position and scale of a piece's sprite: a mirrored piece is drawn from its far edge. */
export function placePiece(
  piece: TilePiece,
  flip: { flipX: boolean; flipY: boolean },
): { x: number; y: number; scaleX: 1 | -1; scaleY: 1 | -1 } {
  return {
    x: piece.dx + (flip.flipX ? piece.width : 0),
    y: piece.dy + (flip.flipY ? piece.height : 0),
    scaleX: flip.flipX ? -1 : 1,
    scaleY: flip.flipY ? -1 : 1,
  }
}
