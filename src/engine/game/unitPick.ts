// Which character or object a tap lands on: the body drawn on the screen, not only the point under
// its feet, so a finger on a soldier's head picks it too.

import type { WorldObject } from '@/sim/objects'
import type { Unit } from '@/sim/world'
import { PROJECTION_Y_SCALE, worldToScreen } from '../map/projection'

/** Half the width of the body that takes a tap, at least (map pixels). */
const PICK_HALF_WIDTH = 12
/** How far above the feet the body takes a tap (map pixels): a standing soldier's sprite. */
const PICK_HEIGHT = 44
/** The same for an object on the ground: the decoy's sprite is 14 pixels high (SEGNUELO.ANM). */
export const OBJECT_PICK_HEIGHT = 16
/** The same for a barrel: its sprite is 24 pixels high, 22 of them above its feet (BARRIL.ANM). */
export const BARREL_PICK_HEIGHT = 24

/** What can be tapped: a body standing on the map. */
export interface Pickable {
  x: number
  y: number
  z: number
  radius: number
}

/**
 * The thing whose body is under the map pixel (`mx`, `my`), the one whose middle is nearest if
 * several are; null if none. `accept` leaves some out (the selected one, the ones that are not
 * shown…); `height` is how far above the feet the body takes a tap, the same for all or each one's.
 */
export function unitAt<T extends Pickable = Unit>(
  units: readonly T[],
  mx: number,
  my: number,
  accept: (unit: T) => boolean = () => true,
  pickHeight: number | ((unit: T) => number) = PICK_HEIGHT,
): T | null {
  let best: T | null = null
  let bestDistance = Infinity
  for (const unit of units) {
    if (!accept(unit)) continue
    const height = typeof pickHeight === 'number' ? pickHeight : pickHeight(unit)
    const [fx, fy] = worldToScreen(unit.x, unit.y, unit.z)
    const halfWidth = Math.max(unit.radius, PICK_HALF_WIDTH)
    const below = unit.radius * PROJECTION_Y_SCALE
    if (Math.abs(mx - fx) > halfWidth || my < fy - height || my > fy + below) continue
    const d = Math.hypot(mx - fx, my - (fy - height * 0.5))
    if (d < bestDistance) {
      bestDistance = d
      best = unit
    }
  }
  return best
}

/** The object lying on the map under the map pixel (`mx`, `my`): shown and not carried. */
export function objectAt(objects: readonly WorldObject[], mx: number, my: number) {
  return unitAt(
    objects,
    mx,
    my,
    (o) => o.shown && o.holder === null,
    (o) => (o.kind === 'barrel' ? BARREL_PICK_HEIGHT : OBJECT_PICK_HEIGHT),
  )
}
