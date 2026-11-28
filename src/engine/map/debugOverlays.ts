// Debug layers drawn in map (screen-pixel) space, above the tiles.

import { Graphics } from 'pixi.js'

import type { SecFile, SectorType } from '@/formats/sec'
import type { VolFile, VolPoly } from '@/formats/vol'
import { PROJECTION_Y_SCALE, worldToScreen } from './projection'

const SECTOR_COLORS: Record<SectorType, number> = {
  ground: 0x8bc34a,
  shallowWater: 0x4fc3f7,
  snowOrSand: 0xffe082,
  deepWater: 0x1e40ff,
  conveyor: 0xba68c8,
  unknown: 0x9e9e9e,
}
const NOT_WALKABLE_COLOR = 0xff1744

/** Draws a VOL polygon's outline (or its radius, for polygons without vertices) projected. */
function drawPolyOutline(g: Graphics, poly: VolPoly, color: number): void {
  if (poly.points.length >= 2) {
    const flat = poly.points.flatMap(([px, py]) => worldToScreen(poly.cx + px, poly.cy + py))
    g.poly(flat).stroke({ color, pixelLine: true })
  } else if (poly.radius) {
    const [x, y] = worldToScreen(poly.cx, poly.cy)
    g.ellipse(x, y, poly.radius, poly.radius * PROJECTION_Y_SCALE).stroke({
      color,
      pixelLine: true,
    })
  }
  // Centre mark, to compare against the draw order (which sorts by centre Y).
  const [x, y] = worldToScreen(poly.cx, poly.cy)
  g.moveTo(x - 3, y)
    .lineTo(x + 3, y)
    .moveTo(x, y - 3)
    .lineTo(x, y + 3)
    .stroke({ color, pixelLine: true })
}

export function createVolOutlines(vol: VolFile): Graphics {
  const g = new Graphics({ label: 'debug:vol' })
  for (const poly of vol.polys) {
    drawPolyOutline(
      g,
      poly,
      poly.name === 'BASE' ? 0xffffff : poly.kind === 'POLY' ? 0xffd600 : 0x00e5ff,
    )
  }
  return g
}

export function createChoqOutlines(choq: VolFile): Graphics {
  const g = new Graphics({ label: 'debug:choq' })
  for (const poly of choq.polys) drawPolyOutline(g, poly, 0xff40ff)
  return g
}

export function createSecNavmesh(sec: SecFile): Graphics {
  const g = new Graphics({ label: 'debug:sec' })
  for (const sector of [...sec.sectors, ...sec.bridgeSectors]) {
    const flat = sector.points.flatMap((i) => {
      const [x, y] = sec.vertices[i]!
      return worldToScreen(x, y)
    })
    const color = sector.notWalkable ? NOT_WALKABLE_COLOR : SECTOR_COLORS[sector.type]
    g.poly(flat)
      .fill({ color, alpha: sector.notWalkable ? 0.45 : 0.3 })
      .stroke({ color, alpha: 0.9, pixelLine: true })
  }
  return g
}
