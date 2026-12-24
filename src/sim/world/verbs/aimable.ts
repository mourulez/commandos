// What the commandos' weapons can be aimed at (docs/motor/mirilla.md §1.5): the cursors of the
// weapons of the hand (0x18, 0x19 and 0x1c to 0x1f) only find, in the selection list, the commandos
// and the elements with bit 1 in `bicho+0x234` (FUN_00598430). Anything else under the tap is
// ground.

import { RUIN } from '../../destructible'
import { lying, type WorldObject } from '../../objects'
import type { Unit } from '../unit'

/**
 * A character a weapon can be aimed at: alive (acMuerte takes it out of the selection list as soon
 * as it starts to die, `0x512d5e`), with an acMuerte (its mask, 0x81; the patrol boat has none and
 * is not one), and on the map or, a German gunner, at his machine-gun nest: whoever gets in a
 * vehicle or a house leaves the list (FUN_005375c0).
 */
export function aimableUnit(u: Unit): boolean {
  if (u.death || u.energy === null || u.gone || u.holder !== null || u.house) return false
  return !u.aboard || u.gunner !== null
}

/**
 * An object a weapon can be aimed at: one whose actions give it the bit (`WorldObject.aimable`),
 * on the map. A nest with a German at it is not: he takes its place in the list (FUN_00514190).
 * Nor is a truck that has blown up: the first tick of its destruction (`step` 1, FUN_004ff6b0)
 * takes it out of the list for good (ReceptorImpactosVeh's method 2, FUN_00506800 → FUN_00501680 →
 * FUN_006197f0), some ticks before it shows its wreck.
 */
export function aimableObject(o: WorldObject, units: readonly Unit[]): boolean {
  if (!o.aimable || !lying(o)) return false
  if (o.wreck && o.wreck.state !== RUIN.standing && o.wreck.step !== 1) return false
  return !o.nest || !units.some((u) => u.gunner !== null && u.aboard?.craft === o.id)
}
