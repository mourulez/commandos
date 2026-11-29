// Which parts of the baked map must be drawn again over a character drawn live. Pure maths.
//
// The map (polygons and still entities) is baked once in draw order. A moving character is drawn
// on top of it, and every item that the sort would put in front of the character is drawn again
// over it, clipped to the character's rectangle. Inside that rectangle the result is the baked
// map with the character inserted in its place; outside, the baked map is untouched.

import {
  compareVolumes,
  footprintOf,
  rectsOverlap,
  screenBounds,
  section,
  type Footprint,
  type Rect,
  type SortablePoly,
} from './sortPolys'

export interface OccluderItem<T extends SortablePoly = SortablePoly> {
  item: T
  /** Position in the baked draw order. */
  index: number
  footprint: Footprint
  bounds: Rect
}

/** Precomputes what the per-frame test needs, for the baked map's draw order. */
export function prepareOccluders<T extends SortablePoly>(order: readonly T[]): OccluderItem<T>[] {
  return order
    .map((item, index) => ({
      item,
      index,
      footprint: footprintOf(item),
      bounds: screenBounds(item),
    }))
    .filter(({ item, bounds }) => item.name !== 'BASE' && bounds !== null)
}

/**
 * With no geometric constraint, is the item in front of the unit? A character pressed against a
 * long wall has a circle that overlaps its footprint, and the wall's centre can be far along it:
 * the unit's point is compared with the footprint where it stands (the middle of its section at
 * the unit's x). Off the footprint's x-range, the centres are compared, as the sort does.
 */
function fallbackInFront(entry: OccluderItem, unit: SortablePoly): boolean {
  const cut = entry.footprint && section(entry.footprint, unit.cx)
  if (cut) return unit.cy < (cut[0] + cut[1]) / 2
  return entry.item.cy > unit.cy
}

/**
 * Items to draw over `unit` (whose sprites cover `unitRect`), in draw order. An item overlapping
 * the rectangle is in front when the sort rules say so (rules 1 and 2 of sortPolys); with no
 * geometric constraint, when the unit stands north of the middle of its footprint
 * (`fallbackInFront`). Once one item is in front, the later overlapping ones are kept too, unless
 * the rules put them behind: in the baked map they cover that item.
 */
export function itemsInFront<T extends SortablePoly>(
  items: readonly OccluderItem<T>[],
  unit: SortablePoly,
  unitRect: Rect,
): OccluderItem<T>[] {
  const unitFootprint = footprintOf(unit)
  const overlapping: { entry: OccluderItem<T>; order: -1 | 0 | 1 }[] = []
  let firstFront = Infinity
  for (const entry of items) {
    if (!rectsOverlap(entry.bounds, unitRect)) continue
    // -1: the unit goes before (behind) the item.
    const order = compareVolumes(unit, unitFootprint, entry.item, entry.footprint)
    overlapping.push({ entry, order })
    const front = order === -1 || (order === 0 && fallbackInFront(entry, unit))
    if (front) firstFront = Math.min(firstFront, entry.index)
  }
  return overlapping
    .filter(({ entry, order }) => entry.index >= firstFront && order !== 1)
    .map(({ entry }) => entry)
}
