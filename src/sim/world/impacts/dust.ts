// The dust of the shots that miss: its sparks, and what it hits while it is there
// (docs/motor/disparo.md).

import { locate } from '../../nav/navMesh'
import { MISS_DUST, type Puff, type Vec3 } from '../../shot'
import { createSparks, dustSparks, type Sparks } from '../../sparks'
import type { Sim } from '../internals'

/**
 * The dust a shot leaves where it misses, as an element of the world (FUN_005d1380: a bicho with
 * ClassAcPuff and ClassAcPSChispas). Made in the tick `born`, its actions run from the next one
 * (`FUN_006195e0` puts it in the list of those to come, FUN_00619630 moves them in after the
 * tick); its tick counts DISPFALL's ANDAR down (8) and, past it, takes it away (MSG_DESTRUIR):
 * it is there on ticks `born + 1` to `until` = `born + 9`. Meanwhile the physics finds what
 * touches it (`touchDusts`), and its sparks fly.
 */
export interface Dust {
  readonly id: string
  readonly at: Vec3
  readonly sector: number
  readonly born: number
  readonly until: number
  /** What it hits with, while it has power; null: nothing (or spent). */
  puff: Puff | null
  /** Its sparks (ClassAcPSChispas), null without a projection or once they are done. */
  sparks: Sparks | null
}

/**
 * The dust where a shot misses (FUN_005d1380): an element in the sector under it, with its
 * ClassAcPuff (`puff`, what it hits with, if anything) and its ClassAcPSChispas (`dustSparks`,
 * with the colour of that sector's ground; none without a projection). It is there from the
 * next tick to `until` (`Dust`).
 */
export function makeDust(w: Sim, at: Vec3, puff: Puff | null): void {
  const sector = locate(w.mesh, at[0], at[1], at[2])
  let sparks: Sparks | null = null
  if (w.project) {
    const [record, seed] = dustSparks(w.mesh.sectors[sector]?.typeId, w.snow, w.dustSeed)
    w.dustSeed = seed
    ;[sparks, w.sparksMade] = createSparks(record, w.sparksMade, record)
  }
  w.dusts.push({
    id: `dust:${w.dustMade++}`,
    at,
    sector,
    born: w.tick,
    until: w.tick + MISS_DUST.ticks + 1,
    puff: puff && { ...puff },
    sparks,
  })
}
