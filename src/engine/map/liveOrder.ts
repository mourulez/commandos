// Draw order of the characters drawn live, among themselves. Pure maths.
//
// Each one is a volume like the map's (its collision cylinder), and the game's comparison of two
// volumes decides (FUN_0062df50). Where it gives no order, the one whose feet are further south
// (larger world y) goes in front. The game sorts its moving entities in another list every frame
// (FUN_00622790), not analysed: this is ours.

import { compareVolumes, toVolume, type SortablePoly } from './sortPolys'

/** Indices of `items` in draw order, back to front. */
export function liveOrder(items: readonly SortablePoly[]): number[] {
  const volumes = items.map(toVolume)
  const before = (i: number, j: number) => {
    const order = compareVolumes(volumes[i]!, volumes[j]!)
    if (order !== 0) return order === 1
    return items[i]!.cy < items[j]!.cy || (items[i]!.cy === items[j]!.cy && i < j)
  }
  const order: number[] = []
  for (let i = 0; i < items.length; i++) {
    const at = order.findIndex((j) => before(i, j))
    if (at < 0) order.push(i)
    else order.splice(at, 0, i)
  }
  return order
}
