// The pieces the explosions throw (debris.ts) and their sparks.

import { createDebris, type DebrisGround, type DebrisLaunch, stepDebris } from '../../debris'
import { containsPoint, inwardNormal, locate, sectorZ } from '../../nav/navMesh'
import { createSparks, type Sparks, stepSparks } from '../../sparks'
import type { Sim } from '../internals'

/** The pieces thrown, each in the sector under it (FUN_00483060). */
export function throwDebris(w: Sim, from: string, pieces: readonly DebrisLaunch[]): void {
  for (const piece of pieces) {
    const [x, y, z] = piece.at
    const id = `${from}:debris:${w.debrisThrown++}`
    let sparks: Sparks | null = null
    if (piece.sparks && w.project) {
      ;[sparks, w.sparksMade] = createSparks(piece.sparks, w.sparksMade)
    }
    w.debris.push(createDebris(id, piece, locate(w.mesh, x, y, z), sparks))
  }
}

/** The SEC as the pieces see it: its sectors' outlines, planes, water and edges. */
function debrisGround(w: Sim): DebrisGround {
  const sectors = w.mesh.sectors
  return {
    inside: (s, x, y) => {
      const sector = sectors[s]
      if (!sector) return false
      const b = sector.bounds
      return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && containsPoint(sector.points, x, y)
    },
    locate: (x, y, z) => locate(w.mesh, x, y, z),
    floor: (s, x, y) => sectorZ(sectors[s]!, x, y),
    water: (s) => sectors[s]?.water ?? false,
    edges: (s) => {
      const sector = sectors[s]
      if (!sector) return []
      return sector.points.map((from, i) => ({ from, normal: inwardNormal(sector, i) }))
    },
  }
}

/**
 * The first `flying` pieces thrown (ClassAcBoundAround), with the other actions; the gone ones
 * leave. Each one's sparks (ClassAcPSChispas) after it: on while it flies (MSGA_CHISPAS_OFF when
 * it stops), gone with it.
 */
export function flyDebris(w: Sim, flying: number): void {
  const ground = debrisGround(w)
  for (let i = 0; i < flying; i++) {
    const d = w.debris[i]!
    stepDebris(d, ground)
    const sparks = d.sparks
    if (!sparks) continue
    if (d.gone || !w.project) {
      d.sparks = null
      continue
    }
    sparks.on = sparks.on && d.moving
    stepSparks(sparks, sparks.on ? w.project(d.x, d.y, d.z) : null)
    if (sparks.done) d.sparks = null
  }
  for (let i = w.debris.length - 1; i >= 0; i--) if (w.debris[i]!.gone) w.debris.splice(i, 1)
}
