// Which character a tap lands on: the body drawn on the screen, not only the point under its feet,
// so a finger on a soldier's head picks it too.

import type { Unit } from '@/sim/world'
import { PROJECTION_Y_SCALE, worldToScreen } from '../map/projection'

/** Half the width of the body that takes a tap, at least (map pixels). */
const PICK_HALF_WIDTH = 12
/** How far above the feet the body takes a tap (map pixels): a standing soldier's sprite. */
const PICK_HEIGHT = 44

/**
 * The unit whose body is under the map pixel (`mx`, `my`), the one whose middle is nearest if
 * several are; null if none. `accept` leaves units out (the selected one, the ones that are not
 * shown…).
 */
export function unitAt(
  units: readonly Unit[],
  mx: number,
  my: number,
  accept: (unit: Unit) => boolean = () => true,
): Unit | null {
  let best: Unit | null = null
  let bestDistance = Infinity
  for (const unit of units) {
    if (!accept(unit)) continue
    const [fx, fy] = worldToScreen(unit.x, unit.y, unit.z)
    const halfWidth = Math.max(unit.radius, PICK_HALF_WIDTH)
    const below = unit.radius * PROJECTION_Y_SCALE
    if (Math.abs(mx - fx) > halfWidth || my < fy - PICK_HEIGHT || my > fy + below) continue
    const d = Math.hypot(mx - fx, my - (fy - PICK_HEIGHT * 0.5))
    if (d < bestDistance) {
      bestDistance = d
      best = unit
    }
  }
  return best
}
