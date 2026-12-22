// How the hand and auUsar get to an element and turn to it.

import { type Body, inReach, lying } from '../../objects'
import { angleTo } from '../angles'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'

/**
 * How an action of the commando gets to an element and faces it before acting on it: the hand's
 * (ClassAUCoger `+0x160`, `+0x178`, `+0x174`, `+0x170`) and auUsar's (FUN_00432c60), which go the
 * same way. The state is 2 while walking and 5 while turning.
 */
export interface Reach {
  state: number
  object: string | null
  /** A body instead of an object (the hand's `+0x17c`). */
  unit: string | null
  ticks: number
  angle: number
}

/**
 * The character `id` if it is a body on the map (acMuerte's last state, not carried) that is not
 * `u` itself; null otherwise.
 */
export function lyingBody(w: Sim, id: string | null, u?: Unit): Unit | null {
  const body = id === null ? undefined : w.unit(id)
  if (!body || body === u || body.death?.phase !== 'body' || body.holder !== null) return null
  return body
}

/**
 * One tick of the way the hand and auUsar get to their element (FUN_004253e0, FUN_00432c60), by
 * the state:
 * - 2: walking to it. Gone or carried by someone, it gives up. Within reach (FUN_0055aca0), it
 *   stops and turns to it (FUN_00424cd0: MSGO_MOTOR_SETANG, the angle kept, a counter of 3);
 *   then 5. The walk over without getting there, it gives up (OURS: the end of its "ir a",
 *   FUN_0041e4e0, has not been read).
 * - 5: facing it within 5°, or once the counter has gone below 0 (4 ticks at most), it is
 *   there.
 *
 * Returns 'busy', 'lost' (it gave up) or 'there'.
 */
export function stepReach(w: Sim, u: Unit, reach: Reach): 'busy' | 'lost' | 'there' {
  const object = reach.object ? w.object(reach.object) : undefined
  const o: Body | null = object ? (lying(object) ? object : null) : lyingBody(w, reach.unit, u)
  if (reach.state === 2) {
    if (!o) {
      endOrder(u)
      return 'lost'
    }
    if (inReach(u, o)) {
      endOrder(u)
      reach.angle = angleTo(u, o.x, o.y)
      u.turnTo = reach.angle
      reach.ticks = 3
      reach.state = 5
    } else if (u.path.length === 0) return 'lost'
    return 'busy'
  }
  if (Math.abs(u.angle - reach.angle) >= 5 && reach.ticks-- >= 1) return 'busy'
  return 'there'
}
