// The minimap of the «Mapa y objetivos» screen (ours): the mission's own map, composed from its
// VOL tiles as the game draws them, without the hidden ones, and reduced.

import { sortPolys, type SortablePoly } from '../src/engine/map/sortPolys.ts'
import { tileScreenY } from '../src/engine/map/projection.ts'
import { placePiece, tilePieces } from '../src/engine/map/tileLayout.ts'
import type { VolFile, VolPoly, VolTile } from '../src/formats/vol.ts'
import type { Picture } from './bmp.ts'

/** The longer side of a minimap, at most. */
export const MINIMAP_SIZE = 1024

/** Draws one tile of `image` over `map`. */
function drawTile(map: Picture, tile: VolTile, image: Picture): void {
  const { flipX, flipY, light } = tile.transform
  const repeat = tile.sprite.toUpperCase().endsWith('.BMP')
  const gain = 1 + tile.brightness / 100
  for (const piece of tilePieces({ ...tile, flipX, flipY }, image.width, image.height, repeat)) {
    const at = placePiece(piece, { flipX, flipY })
    const left = tile.x + at.x - (flipX ? piece.width : 0)
    const top = tileScreenY(tile.y) + at.y - (flipY ? piece.height : 0)
    for (let y = 0; y < piece.height; y++) {
      const my = top + y
      if (my < 0 || my >= map.height) continue
      const sy = piece.srcY + (flipY ? piece.height - 1 - y : y)
      for (let x = 0; x < piece.width; x++) {
        const mx = left + x
        if (mx < 0 || mx >= map.width) continue
        const sx = piece.srcX + (flipX ? piece.width - 1 - x : x)
        const from = 4 * (sy * image.width + sx)
        const alpha = image.rgba[from + 3]! / 255
        if (alpha === 0) continue
        const to = 4 * (my * map.width + mx)
        for (let c = 0; c < 3; c++) {
          const colour = Math.min(255, image.rgba[from + c]! * gain) * alpha
          const below = map.rgba[to + c]!
          // A Uint8Array wraps around instead of stopping at 255.
          map.rgba[to + c] = Math.min(255, Math.round(colour + below * (light ? 1 : 1 - alpha)))
        }
      }
    }
  }
}

/** Reduces `source` by `factor` (≥ 1), each pixel the mean of the ones it covers. */
export function reduce(source: Picture, factor: number): Picture {
  const width = Math.max(1, Math.round(source.width / factor))
  const height = Math.max(1, Math.round(source.height / factor))
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * source.height) / height)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * source.height) / height))
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * source.width) / width)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * source.width) / width))
      const sum = [0, 0, 0, 0]
      for (let sy = y0; sy < y1; sy++)
        for (let sx = x0; sx < x1; sx++)
          for (let c = 0; c < 4; c++) sum[c]! += source.rgba[4 * (sy * source.width + sx) + c]!
      const count = (x1 - x0) * (y1 - y0)
      for (let c = 0; c < 4; c++) rgba[4 * (y * width + x) + c] = Math.round(sum[c]! / count)
    }
  }
  return { width, height, rgba }
}

/** `images` are the WAD's, by the name the VOL calls them. */
export function renderMinimap(vol: VolFile, images: ReadonlyMap<string, Picture>): Picture {
  const { mapWidth: width, mapHeight: height } = vol
  const map: Picture = { width, height, rgba: new Uint8Array(width * height * 4) }
  for (let i = 3; i < map.rgba.length; i += 4) map.rgba[i] = 255
  for (const poly of sortPolys<SortablePoly>(vol.polys) as VolPoly[])
    for (const tile of poly.tiles) {
      const image = tile.hidden ? undefined : images.get(tile.sprite)
      if (image) drawTile(map, tile, image)
    }
  return reduce(map, Math.max(1, Math.max(width, height) / MINIMAP_SIZE))
}
