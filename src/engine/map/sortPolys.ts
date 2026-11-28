import type { VolPoly } from '@/formats/vol'

/**
 * Draw order of the map polygons. The original algorithm is unknown; this v1 draws `BASE` (the
 * ground) first and then everything else by world centre Y ascending, keeping file order on ties.
 * It is isolated here so it can be replaced without touching the scene.
 */
export function sortPolys<T extends Pick<VolPoly, 'name' | 'cy'>>(polys: readonly T[]): T[] {
  const base = polys.filter((p) => p.name === 'BASE')
  const rest = polys.filter((p) => p.name !== 'BASE')
  // Array.prototype.sort is stable, so ties keep the file order.
  return [...base, ...rest.sort((a, b) => a.cy - b.cy)]
}
