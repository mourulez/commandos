// Debug layers drawn in map (screen-pixel) space, above the tiles.

import { Graphics } from 'pixi.js'

import type { MissionEntity } from '@/formats/entities'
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

const SIDE_COLORS: Record<string, number> = { ALIADO: 0x00e676, ALEMAN: 0xff5252 }
const NEUTRAL_COLOR = 0xffd600
/** Patrol soldiers whose position is our assumption. */
const ASSUMED_COLOR = 0xff9100

/**
 * One marker per drawn entity at its `.XYZ`: a cross on the point, the collision radius as a
 * projected ellipse and, for a polygon (the truck), the polygon turned by the angle.
 * `footprint` gives the polygon points relative to the entity (empty if it has none).
 */
export function createEntityMarkers(
  entities: readonly {
    entity: MissionEntity
    anchor: [number, number]
    footprint: readonly [number, number][]
  }[],
): Graphics {
  const g = new Graphics({ label: 'debug:entities' })
  for (const { entity, anchor, footprint } of entities) {
    const color = entity.positionAssumed
      ? ASSUMED_COLOR
      : (SIDE_COLORS[entity.side ?? ''] ?? NEUTRAL_COLOR)
    const [x, y] = anchor
    const r = entity.collisionRadius
    g.ellipse(x, y, r, r * PROJECTION_Y_SCALE).stroke({ color, width: 1.5 })
    if (footprint.length >= 3 && entity.position) {
      const [ex, ey] = entity.position
      g.poly(footprint.flatMap(([px, py]) => worldToScreen(ex + px, ey + py))).stroke({
        color,
        pixelLine: true,
      })
    }
    g.moveTo(x - 5, y)
      .lineTo(x + 5, y)
      .moveTo(x, y - 5)
      .lineTo(x, y + 5)
      .stroke({ color: 0xffffff, width: 3 })
      .moveTo(x - 5, y)
      .lineTo(x + 5, y)
      .moveTo(x, y - 5)
      .lineTo(x, y + 5)
      .stroke({ color, width: 1.5 })
  }
  return g
}
