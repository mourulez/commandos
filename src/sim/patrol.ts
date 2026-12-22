// A soldier walking its own route: the game's acPatrulla (ClassAcPatrulla, vtable 0x6ee240), with
// the routes read by FUN_00516780. See docs/motor/patrullas.md.

import type { EntityRoute } from '@/formats/entities'
import type { Behaviour, Unit, World } from './world'

/** What acPatrulla keeps between ticks. */
export interface RouteMemory {
  kind: 'route'
  /** `+0x40`: 5 walking, 4 arrived, 1 or 10 done, 11 stuck; `start` before the first leg. */
  state: 'start' | 'walking' | 'arrived' | 'done' | 'stuck'
  /** `+0x48`. */
  sub: number
  index: number
  previous: number
  step: number
  countdown: number
  /** The leg's speed (`+0x78`). */
  speed: number
  /** Where a link gets it in (`+0x6c`), and whether into a house (`+0x58`). */
  entry: [number, number]
  house: boolean
}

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
): Behaviour & { memory: RouteMemory } {
  const points = route.points
  const m: RouteMemory = {
    kind: 'route',
    state: points.length > 0 ? 'start' : 'done',
    sub: 9,
    index: 0,
    previous: 0,
    step: 1,
    countdown: 0,
    speed: 0,
    entry: [0, 0],
    house: false,
  }

  /**
   * FUN_005163f0: MSGO_MOTOR_GOTO and MSGO_MOTOR_SETVEL to the motor, at the leg's speed or, while
   * its brain has given MSGA_PATRULLA_SETVEL, at that one (`Unit.patrolSpeed`).
   */
  const goTo = (u: Unit, world: World) => {
    const [x, y] = points[m.index]!.position
    const v = u.patrolSpeed ?? m.speed
    world.order({ type: 'moveTo', unit: u.id, x, y, run: false, speed: v, direct: true })
  }

  /** FUN_00515a90 and FUN_005165c0: the leg to `index`, then on to walking it. */
  const send = (u: Unit, world: World) => {
    const leg = route.type === 'PINGPONG' && m.step < 0 ? m.previous : m.index
    m.speed = points[leg]!.speed
    onLeg?.(m.speed)
    m.state = 'walking'
    goTo(u, world)
  }

  /** MSGA_MOTOR_PUNTOALCANZADO for the leg's point: the motor stopped within its reach of it. */
  const reached = (u: Unit, world: World) => {
    const [x, y] = points[m.index]!.position
    return world.arrivedAt(u, x, y)
  }

  /** FUN_00517560. */
  const advance = (u: Unit, world: World) => {
    m.previous = m.index
    m.index += m.step
    if (m.index < 0 || m.index >= points.length) {
      switch (route.type) {
        case 'LOOP':
          m.index = 0
          m.step = 1
          break
        case 'PINGPONG':
          m.index -= 2 * m.step
          m.step = -m.step
          break
        case 'JUMP': {
          // Straight to the first point, without walking (MSGO_MOTOR_BORRAFISICA).
          const [x, y, z] = points[0]!.position
          Object.assign(u, { x, y, z, prevX: x, prevY: y, prevZ: z })
          m.index = Math.min(1, points.length - 1)
          m.step = 1
          break
        }
        case 'EXIT':
        case 'STOPPED':
          m.index = m.previous
          m.state = 'done'
          return
      }
    }
    send(u, world)
  }

  /** FUN_005177e0, once the soldier is on its point. */
  const atPoint = (u: Unit, world: World) => {
    const point = points[m.index]!
    for (;;) {
      switch (m.sub) {
        case 2:
          m.sub = 4
          if (point.angle !== 0) {
            // MSGO_MOTOR_PARAR + MSGO_MOTOR_SETANG: the motor turns it, 45° a tick at most.
            world.order({ type: 'face', unit: u.id, angle: point.angle })
            return
          }
          break
        case 4:
          m.sub = 0
          if (point.link) {
            if (!world.inside(u)) {
              // FUN_00516230.
              const link = world.linkEntry(u, point.link)
              if (!link) m.state = 'stuck'
              else {
                m.entry = link.point
                m.house = link.house
                m.sub = 5
              }
              return
            }
            // FUN_00516070.
            world.linkStop(u, point.house !== undefined)
            m.countdown = LEAVE_TRIES
            m.sub = 6
            return
          }
          break
        case 5:
          if (!world.linkEnter(u, point.link!, m.entry)) {
            const [x, y] = m.entry
            world.order({
              type: 'moveTo',
              unit: u.id,
              x,
              y,
              run: false,
              speed: m.speed,
              direct: true,
            })
            return
          }
          if (!m.house) {
            m.sub = 0
            return
          }
          m.countdown = point.wait
          m.sub = m.countdown !== 0 ? 7 : 3
          return
        case 6:
          if (m.countdown === 0) {
            m.state = 'stuck'
            return
          }
          m.countdown--
          if (!world.linkLeave(u)) return
          m.countdown = 0
          m.sub = m.house ? 3 : 0
          return
        case 7:
          if (m.countdown !== 0) {
            m.countdown--
            return
          }
          world.linkStop(u, true)
          m.countdown = LEAVE_TRIES
          m.sub = 6
          return
        case 0:
          m.countdown = point.wait
          if (m.countdown !== 0) {
            m.sub = 1
            return
          }
          m.sub = 3
          break
        case 1:
          if (m.countdown !== 0) {
            m.countdown--
            return
          }
          m.sub = 3
          break
        case 3:
          m.sub = 8
          break
        default:
          // 8: back to walking (state 5, sub-state 9), and on to the next point.
          m.sub = 9
          advance(u, world)
          return
      }
    }
  }

  return {
    memory: m,
    nextPoint() {
      const [x, y, z] = points[m.index]?.position ?? [0, 0, 0]
      return [x, y, z]
    },
    tick(u, world) {
      if (m.state === 'start') {
        send(u, world)
        return
      }
      if (m.state === 'walking') {
        if (!reached(u, world)) {
          goTo(u, world)
          return
        }
        // MSGA_MOTOR_PUNTOALCANZADO (FUN_00517cd0): state 4, and from sub-state 9 to 2.
        m.state = 'arrived'
        if (m.sub === 9) m.sub = 2
      }
      if (m.state === 'arrived') atPoint(u, world)
    },
  }
}
