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
 * - 4: the point's `.CONT`, a link to an element by its name. On foot, FUN_00516230 asks it to
 *   get in (`World.linkEntry`: a vehicle or a house within 200) and 5 goes to it until it is in
 *   (`World.linkEnter`), then on to 0 (a vehicle) or, in a house, waits its `.ESPERA` (7) and
 *   gets out again; nothing to get into, the patrol stops (state 11). In a vehicle, FUN_00516070
 *   stops it (unless the point has `.CASA`) and 6 asks to get out (MSGA_PUEDO_BAJAR,
 *   `World.linkLeave`) for 25 ticks at most, then on to 0 (3 out of a house); still in, it stops
 *   (state 11);
 * - 0: take the point's `.ESPERA`; with one, 1 counts it down one tick at a time;
 * - 3 → 8: the point's `.EVENTO` (none in MAPA0000), then back to walking;
 *
 * and FUN_00517560 picks the next point by `.TIPORUTA` and announces the leg (MSGA_ROUTE_CHANGED,
 * at the speed of the point it goes to; turning back on a PINGPONG, of the point it leaves).
 *
 * While walking (state 5, sub-state 9), every tick FUN_005163f0 sends the point and the speed
 * straight to the motor (MSGO_MOTOR_GOTO + MSGO_MOTOR_SETVEL): a straight line, with no A* and no
 * route follower. The leg is over only when the motor reports that point reached
 * (MSGA_MOTOR_PUNTOALCANZADO, FUN_00517cd0); a motor that gave up gets the point again the next
 * tick.
 *
 * ASSUMPTION: the route starts at its first point (where the data puts the soldier).
 */
/** FUN_00516070: the ticks a link out asks to get out before the patrol gives up (`+0x4c` = 25). */
const LEAVE_TRIES = 25

export function patrolRoute(
  route: EntityRoute,
  /** MSGA_ROUTE_CHANGED to the owner's other actions, with the leg's speed. */
  onLeg?: (speed: number) => void,
): Behaviour {
  const points = route.points
  let state: 'start' | 'walking' | 'arrived' | 'done' | 'stuck' =
    points.length > 0 ? 'start' : 'done'
  let sub = 9
  let index = 0
  let previous = 0
  let step = 1
  let countdown = 0
  /** The leg's speed (`+0x78`). */
  let speed = 0
  /** Where a link gets it in (`+0x6c`), and whether into a house (`+0x58`). */
  let entry: [number, number] = [0, 0]
  let house = false

  /**
   * FUN_005163f0: MSGO_MOTOR_GOTO and MSGO_MOTOR_SETVEL to the motor, at the leg's speed or, while
   * its brain has given MSGA_PATRULLA_SETVEL, at that one (`Unit.patrolSpeed`).
   */
  const goTo = (u: Unit, world: World) => {
    const [x, y] = points[index]!.position
    const v = u.patrolSpeed ?? speed
    world.order({ type: 'moveTo', unit: u.id, x, y, run: false, speed: v, direct: true })
  }

  /** FUN_00515a90 and FUN_005165c0: the leg to `index`, then on to walking it. */
  const send = (u: Unit, world: World) => {
    const leg = route.type === 'PINGPONG' && step < 0 ? previous : index
    speed = points[leg]!.speed
    onLeg?.(speed)
    state = 'walking'
    goTo(u, world)
  }

  /** MSGA_MOTOR_PUNTOALCANZADO for the leg's point: the motor stopped within its reach of it. */
  const reached = (u: Unit, world: World) => {
    const [x, y] = points[index]!.position
    return world.arrivedAt(u, x, y)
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
          if (point.link) {
            if (!world.inside(u)) {
              // FUN_00516230.
              const link = world.linkEntry(u, point.link)
              if (!link) state = 'stuck'
              else {
                entry = link.point
                house = link.house
                sub = 5
              }
              return
            }
            // FUN_00516070.
            world.linkStop(u, point.house !== undefined)
            countdown = LEAVE_TRIES
            sub = 6
            return
          }
          break
        case 5:
          if (!world.linkEnter(u, point.link!, entry)) {
            const [x, y] = entry
            world.order({ type: 'moveTo', unit: u.id, x, y, run: false, speed, direct: true })
            return
          }
          if (!house) {
            sub = 0
            return
          }
          countdown = point.wait
          sub = countdown !== 0 ? 7 : 3
          return
        case 6:
          if (countdown === 0) {
            state = 'stuck'
            return
          }
          countdown--
          if (!world.linkLeave(u)) return
          countdown = 0
          sub = house ? 3 : 0
          return
        case 7:
          if (countdown !== 0) {
            countdown--
            return
          }
          world.linkStop(u, true)
          countdown = LEAVE_TRIES
          sub = 6
          return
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
    nextPoint() {
      const [x, y, z] = points[index]?.position ?? [0, 0, 0]
      return [x, y, z]
    },
    tick(u, world) {
      if (state === 'start') {
        send(u, world)
        return
      }
      if (state === 'walking') {
        if (!reached(u, world)) {
          goTo(u, world)
          return
        }
        // MSGA_MOTOR_PUNTOALCANZADO (FUN_00517cd0): state 4, and from sub-state 9 to 2.
        state = 'arrived'
        if (sub === 9) sub = 2
      }
      if (state === 'arrived') atPoint(u, world)
    },
  }
}
