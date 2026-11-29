// Which parts of the baked map must be drawn again over a character drawn live. Pure maths.
//
// The map (polygons and still entities) is baked once in draw order. A moving character is drawn
// on top of it, and every item that the sort would put in front of the character is drawn again
// over it, clipped to the character's rectangle. Inside that rectangle the result is the baked
// map with the character inserted in its place; outside, the baked map is untouched.

import {
  compareVolumes,
  rectsOverlap,
  screenBounds,
  toVolume,
  type Rect,
  type SortablePoly,
  type Volume,
} from './sortPolys'

export interface OccluderItem<T extends SortablePoly = SortablePoly> {
  item: T
  /** Position in the baked draw order. */
  index: number
  volume: Volume
  footprint: Footprint
  /** Where its tiles are drawn. */
  bounds: Rect
}

/** Precomputes what the per-frame test needs, for the baked map's draw order. */
export function prepareOccluders<T extends SortablePoly>(order: readonly T[]): OccluderItem<T>[] {
  return order
    .map((item, index) => ({
      item,
      index,
      volume: toVolume(item),
      footprint: footprintOf(item),
      bounds: screenBounds(item),
    }))
    .filter(({ item, bounds }) => item.name !== 'BASE' && bounds !== null)
}

/** Footprint in world coordinates: a polygon, a circle (RADIO only) or nothing. */
export type Footprint =
  | { kind: 'polygon'; points: [number, number][] }
  | { kind: 'circle'; x: number; y: number; r: number }
  | null

export function footprintOf(poly: SortablePoly): Footprint {
  if (poly.points.length >= 3) {
    return { kind: 'polygon', points: poly.points.map(([x, y]) => [poly.cx + x, poly.cy + y]) }
  }
  if (poly.radius && poly.radius > 0)
    return { kind: 'circle', x: poly.cx, y: poly.cy, r: poly.radius }
  return null
}

/** The y-interval of the footprint on the vertical line at `x`, or null if it misses it. */
export function section(fp: NonNullable<Footprint>, x: number): [number, number] | null {
  if (fp.kind === 'circle') {
    const d = fp.r * fp.r - (x - fp.x) ** 2
    if (d < 0) return null
    const h = Math.sqrt(d)
    return [fp.y - h, fp.y + h]
  }
  let lo = Infinity
  let hi = -Infinity
  const pts = fp.points
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!
    const [bx, by] = pts[(i + 1) % pts.length]!
    if (ax === bx) {
      if (x === ax) {
        lo = Math.min(lo, ay, by)
        hi = Math.max(hi, ay, by)
      }
    } else if ((x - ax) * (x - bx) <= 0) {
      const y = ay + ((by - ay) * (x - ax)) / (bx - ax)
      lo = Math.min(lo, y)
      hi = Math.max(hi, y)
    }
  }
  return lo <= hi ? [lo, hi] : null
}

/**
 * With no geometric constraint, is the item in front of the unit? A character pressed against a
 * long wall has a circle that overlaps its footprint, and the wall's centre can be far along it:
 * the unit's point is compared with the footprint where it stands (the middle of its section at
 * the unit's x). Off the footprint's x-range, the centres are compared.
 */
function fallbackInFront(entry: OccluderItem, unit: SortablePoly): boolean {
  const cut = entry.footprint && section(entry.footprint, unit.cx)
  if (cut) return unit.cy < (cut[0] + cut[1]) / 2
  return entry.item.cy > unit.cy
}

/**
 * Items to draw over `unit` (whose sprites cover `unitRect`), in draw order. An item overlapping
 * the rectangle is in front when the game's comparison says so (`compareVolumes`); when it gives
 * no order, when the unit stands north of the middle of its footprint (`fallbackInFront`). Once
 * one item is in front, the later overlapping ones are kept too, unless the comparison puts them
 * behind: in the baked map they cover that item.
 */
export function itemsInFront<T extends SortablePoly>(
  items: readonly OccluderItem<T>[],
  unit: SortablePoly,
  unitRect: Rect,
): OccluderItem<T>[] {
  const unitVolume = toVolume(unit)
  const overlapping: { entry: OccluderItem<T>; order: -1 | 0 | 1 }[] = []
  let firstFront = Infinity
  for (const entry of items) {
    if (!rectsOverlap(entry.bounds, unitRect)) continue
    // 1: the unit goes before (behind) the item.
    const order = compareVolumes(unitVolume, entry.volume)
    overlapping.push({ entry, order })
    const front = order === 1 || (order === 0 && fallbackInFront(entry, unit))
    if (front) firstFront = Math.min(firstFront, entry.index)
  }
  return overlapping
    .filter(({ entry, order }) => entry.index >= firstFront && order !== -1)
    .map(({ entry }) => entry)
}
