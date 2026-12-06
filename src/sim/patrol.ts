// A soldier walking its own route: the game's acPatrulla (ClassAcPatrulla, vtable 0x6ee240), with
// the routes read by FUN_00516780. See docs/motor/patrullas.md.

import type { EntityRoute } from '@/formats/entities'
import type { Behaviour, Unit, World } from './world'

/**
 * Walks `route` as acPatrulla does. Its state (`+0x40`) is 5 while walking to a point and 4 once
 * there; on arriving, the sub-state (`+0x48`) runs FUN_005177e0:
 *
 * - 2: turn to the point's `.ANGULO` if it is not 0 (MSGO_MOTOR_PARAR + MSGO_MOTOR_SETANG; that
 *   takes the tick);
 * - 4 → 0: take the point's `.ESPERA`; with one, 1 counts it down one tick at a time;
 * - 3 → 8: the point's `.EVENTO` (none in MAPA0000), then back to walking;
 *
 * and FUN_00517560 picks the next point by `.TIPORUTA` and sends the leg (MSGA_ROUTE_CHANGED, at
 * the speed of the point it goes to; turning back on a PINGPONG, of the point it leaves). The
 * order of a leg is the game's "go to": A* on the SEC and the route follower.
 *
 * ASSUMPTIONS: the route starts at its first point (where the data puts the soldier), the soldier
 * is at a point once its order is over, also if it ended short of it (the game waits for
 * MSGA_MOTOR_PUNTOALCANZADO).
 */
export function patrolRoute(
  route: EntityRoute,
  /** MSGA_ROUTE_CHANGED to the owner's other actions, with the leg's speed. */
  onLeg?: (speed: number) => void,
): Behaviour {
  const points = route.points
  let state: 'start' | 'walking' | 'arrived' | 'done' = points.length > 0 ? 'start' : 'done'
  let sub = 9
  let index = 0
  let previous = 0
  let step = 1
  let countdown = 0

  const send = (u: Unit, world: World) => {
    const leg = route.type === 'PINGPONG' && step < 0 ? previous : index
    const [x, y] = points[index]!.position
    const speed = points[leg]!.speed
    world.order({ type: 'moveTo', unit: u.id, x, y, run: false, speed })
    onLeg?.(speed)
    state = 'walking'
  }

  /** FUN_00517560. */
  const advance = (u: Unit, world: World) => {
    previous = index
    index += step
    if (index < 0 || index >= points.length) {
      switch (route.type) {
        case 'LOOP':
          index = 0
          step = 1
          break
        case 'PINGPONG':
          index -= 2 * step
          step = -step
          break
        case 'JUMP': {
          // Straight to the first point, without walking (MSGO_MOTOR_BORRAFISICA).
          const [x, y, z] = points[0]!.position
          Object.assign(u, { x, y, z, prevX: x, prevY: y, prevZ: z })
          index = Math.min(1, points.length - 1)
          step = 1
          break
        }
        case 'EXIT':
        case 'STOPPED':
          index = previous
          state = 'done'
          return
      }
    }
    send(u, world)
  }

  /** FUN_005177e0, once the soldier is on its point. */
  const atPoint = (u: Unit, world: World) => {
    const point = points[index]!
    for (;;) {
      switch (sub) {
        case 2:
          sub = 4
          if (point.angle !== 0) {
            // MSGO_MOTOR_PARAR + MSGO_MOTOR_SETANG: the motor turns it, 45° a tick at most.
            world.order({ type: 'face', unit: u.id, angle: point.angle })
            return
          }
          break
        case 4:
          sub = 0
          break
        case 0:
          countdown = point.wait
          if (countdown !== 0) {
            sub = 1
            return
          }
          sub = 3
          break
        case 1:
          if (countdown !== 0) {
            countdown--
            return
          }
          sub = 3
          break
        case 3:
          sub = 8
          break
        default:
          // 8: back to walking (state 5, sub-state 9), and on to the next point.
          sub = 9
          advance(u, world)
          return
      }
    }
  }

  return {
    tick(u, world) {
      if (state === 'start') {
        send(u, world)
        return
      }
      if (state === 'walking') {
        if (u.path.length > 0 || u.transition) return
        // MSGA_MOTOR_PUNTOALCANZADO (FUN_00517cd0): state 4, and from sub-state 9 to 2.
        state = 'arrived'
        if (sub === 9) sub = 2
      }
      if (state === 'arrived') atPoint(u, world)
    },
  }
}
