// Cross-checks the sprite names used by the VOL files against the images in the WAD.

import type { VolFile } from '../src/formats/vol.ts'
import type { WadImage } from '../src/formats/wad.ts'

export interface SpriteIndexEntry {
  kind: WadImage['kind']
  width: number
  height: number
  paletteId: number
  /** Tiles in the map VOL that use it, drawn and hidden (`-`). */
  visibleTiles: number
  hiddenTiles: number
  /** Tiles in the CHOQ VOL that use it (never drawn, debug only). */
  choqTiles: number
}

export interface SpriteIndex {
  /** Every WAD image, used or not, by its original name. */
  sprites: Record<string, SpriteIndexEntry>
  /** Names the VOL files use that are not in the WAD. */
  missing: {
    /** Hidden map tiles: not drawn, so tolerated. */
    hidden: string[]
    /** CHOQ tiles: not drawn, so tolerated. */
    choq: string[]
  }
}

export class MissingSpritesError extends Error {
  readonly names: string[]

  constructor(names: string[]) {
    super(`sprites drawn by the map VOL are missing from the WAD: ${names.join(', ')}`)
    this.name = 'MissingSpritesError'
    this.names = names
  }
}

/** Builds the index. Throws `MissingSpritesError` if a drawn (non-hidden) map tile has no image. */
export function buildSpriteIndex(
  images: readonly WadImage[],
  map: VolFile,
  choq?: VolFile,
): SpriteIndex {
  const sprites: Record<string, SpriteIndexEntry> = {}
  for (const image of [...images].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    sprites[image.name] = {
      kind: image.kind,
      width: image.width,
      height: image.height,
      paletteId: image.paletteId,
      visibleTiles: 0,
      hiddenTiles: 0,
      choqTiles: 0,
    }
  }

  const missingVisible = new Set<string>()
  const missingHidden = new Set<string>()
  const missingChoq = new Set<string>()
  for (const tile of map.polys.flatMap((p) => p.tiles)) {
    const entry = sprites[tile.sprite]
    if (entry) {
      if (tile.hidden) entry.hiddenTiles++
      else entry.visibleTiles++
    } else {
      ;(tile.hidden ? missingHidden : missingVisible).add(tile.sprite)
    }
  }
  for (const tile of choq?.polys.flatMap((p) => p.tiles) ?? []) {
    const entry = sprites[tile.sprite]
    if (entry) entry.choqTiles++
    else missingChoq.add(tile.sprite)
  }

  if (missingVisible.size > 0) throw new MissingSpritesError([...missingVisible].sort())
  return {
    sprites,
    missing: { hidden: [...missingHidden].sort(), choq: [...missingChoq].sort() },
  }
}
