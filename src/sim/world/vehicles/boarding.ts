// Getting into a vehicle, its seats, and the orders to whoever sits in it (auUsarVehiculo,
// acUsaHabitaculo).

import { GOTO_REACH } from '../../constants'
import {
  BOARD_USE,
  chooseSeat,
  CRAFT_TYPE,
  type CraftState,
  craftUse,
  DIVE_OUT_USE,
  shoreCandidates,
  sideOnEntry,
} from '../../craft'
import { gunnerFiring } from '../../gunner'
import { closestOnSegment, locate, type Point, sectorZ } from '../../nav/navMesh'
import { nestFire, nestFiring } from '../../nest'
import { lying, type WorldObject } from '../../objects'
import { vehicleGoTo, vehicleSetSpeed, vehicleStop } from '../../vehicle'
import { setPosture } from '../../verbs'
import { gotoClaim, say } from '../actions'
import { standsAt } from '../ground'
import type { Sim } from '../internals'
import type { Command } from '../orders'
import { playPose } from '../poses'
import type { Unit } from '../unit'
import type { UseAction } from '../verbs/use'
import { endOrder } from '../walking/motor'
import { drivable, touchesCraft } from './hulls'

/**
 * The vehicle a commando sits in (ClassAcUsaHabitaculo in its state 0: `bicho+0x138`, the
 * vehicle; `+0x13c`, it drives), and its seat.
 */
export interface Aboard {
  craft: string
  seat: number
  pilot: boolean
}

/**
 * How near the boarding point the walk has to end for the commando to get in (OURS: the game's
 * ClassAcUsaHabitaculo walks there with MotorAndante's own reach, not read).
 */
export const BOARD_REACH = 2 * GOTO_REACH

/** The sector types of land, the ones FUN_00538de0 looks for round a vehicle (0 and 2). */
const LAND_TYPES: ReadonlySet<number> = new Set([0, 2])

/**
 * A commando can get into the vehicle (MSG_SOY_UN_VEHICULO → MSGA_PUEDO_SUBIR): it has
 * acUsaHab and is on foot, the vehicle can be driven (`drivable`), and its use mask, as its
 * acPilotaje leaves it (`craftUse`), shares a bit with the commando's (FUN_005de3f0).
 */
export function canBoard(u: Unit, o: WorldObject, c: CraftState): boolean {
  if (!u.rider || u.aboard || !drivable(o)) return false
  return (craftUse(c) & u.masks.use & BOARD_USE) !== 0
}

/**
 * MSGA_POS_SUBIDA (FUN_00538de0 with the vehicle as it is): where a commando on foot gets into
 * the raft from, the vehicle's radius from its centre, at the first of `shoreCandidates` (round
 * the edges of its sector into land) that lies in a sector the commando can stand on, within
 * 35 in height of it (FUN_00537d70). It does not ask whether the commando fits there. Null:
 * there is none (the raft is not by the shore).
 */
export function boardingPoint(w: Sim, u: Unit, o: WorldObject): [number, number] | null {
  const c = o.craft
  if (c && (c.type & CRAFT_TYPE.raft) === 0) return besideHull(u, o, c)
  const sector = w.mesh.sectors[o.sector]
  if (!sector) return null
  const edges = sector.points.flatMap((p, e) => {
    const portal = sector.portals.find((x) => x.edge === e)
    const behind = portal ? w.mesh.sectors[portal.to] : undefined
    if (!behind || !LAND_TYPES.has(behind.typeId)) return []
    return [{ p, q: sector.points[(e + 1) % sector.points.length]! }]
  })
  for (const [x, y] of shoreCandidates(o, edges, o.craft?.vehicle.radius ?? o.radius)) {
    if (standsAt(w, x, y, o.z)) return [x, y]
  }
  return null
}

/**
 * The game's MSGA_POS_SUBIDA of a vehicle that is not a raft is its point (FUN_00538de0), and the
 * commando walks to it until it runs into the vehicle. OURS, as a point to walk to: the nearest
 * point of its hull's outline to the commando, its radius + 1 out (the hull is an obstacle);
 * a round vehicle's, its radius out.
 */
function besideHull(u: Unit, o: WorldObject, c: CraftState): [number, number] {
  const out = u.radius + 1
  const hull = c.vehicle.hull
  if (hull.length < 3) {
    const away = Math.atan2(u.y - o.y, u.x - o.x)
    const d = c.vehicle.radius + out
    return [o.x + Math.cos(away) * d, o.y + Math.sin(away) * d]
  }
  const a = (o.angle * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const turned = hull.map(([x, y]) => [o.x + x * cos - y * sin, o.y + x * sin + y * cos] as Point)
  let best: [number, number] = [o.x, o.y]
  let bestD = Infinity
  turned.forEach((p, k) => {
    const [x, y] = closestOnSegment([u.x, u.y], p, turned[(k + 1) % turned.length]!)
    const d = Math.hypot(u.x - x, u.y - y)
    if (d >= bestD) return
    bestD = d
    // Out along the edge's outward normal (the hull's vertices go round either way).
    const q = turned[(k + 1) % turned.length]!
    let nx = q[1] - p[1]
    let ny = p[0] - q[0]
    const len = Math.hypot(nx, ny) || 1
    nx /= len
    ny /= len
    if ((x - o.x) * nx + (y - o.y) * ny < 0) {
      nx = -nx
      ny = -ny
    }
    best = [x + nx * out, y + ny * out]
  })
  return best
}

/**
 * auUsar on its way to a vehicle: as soon as it touches it, wherever it was walking to, it gets in
 * (`board`; ClassAcUsaHabitaculo takes MSGA_COLISION_DINAMICA with its vehicle, `0x53adb0` →
 * FUN_005393c0, FUN_00538530). It is asked right after the character's own step, before the
 * contacts' pass turns it away. OURS: also once the walk is over near the boarding point (a
 * hull's is just out of it); if the walk ended elsewhere it gives up saying NM (it could not get
 * there, as the game's walks say when they fail); if the vehicle can no longer be got into,
 * silently. Returns whether it is over.
 */
export function stepBoard(w: Sim, u: Unit, use: UseAction, point: [number, number]): boolean {
  const o = w.object(use.object)
  if (!o?.craft || !lying(o) || !canBoard(u, o, o.craft)) {
    endOrder(u)
    return true
  }
  if (touchesCraft(u, o)) {
    endOrder(u)
    board(w, u, o, o.craft)
    return true
  }
  if (u.path.length > 0) return false
  if (Math.hypot(point[0] - u.x, point[1] - u.y) <= BOARD_REACH + u.radius) board(w, u, o, o.craft)
  else say(w, u, 'NM')
  return true
}

/**
 * The commando gets in (FUN_00537670 picks its seat, `chooseSeat`; FUN_00538530 puts it in): it
 * stops, leaves the world's lists of collisions (MOTOR_BORRAFISICA), is hidden and drawn on its
 * seat; its stack shows the verb to get out. A newcomer that drives takes the driver's seat from
 * a passenger without the skill (MSGA_INTERCAMBIA_POS). The raft's MSGO_ENTRAOSALE_DE_HABITACULO
 * tells its motor whether somebody drives (`VehicleState.pilot`). With acVehDescubierto, an open
 * vehicle, its passengers are left in the soldiers' sight. OURS for the raft: the game takes out
 * of its lists 8 and 0x10 everybody who gets in, but at a machine-gun nest (CRAFT_TYPE.staticGun,
 * FUN_005375c0), and the soldiers see the raft instead, as an enemy's vehicle. With CHIVABANDO the vehicle takes the passenger's side (MSGA_ENTRA_EN_HABITACULO,
 * `sideOnEntry`).
 */
export function board(w: Sim, u: Unit, o: WorldObject, c: CraftState): void {
  const choice = chooseSeat(c, u.rider?.skills ?? 0)
  if (!choice) return
  endOrder(u)
  u.arbiter?.release(gotoClaim(u))
  if (choice.swap) {
    const other = w.unit(choice.swap)
    if (other?.aboard) {
      other.aboard.seat = choice.seat
      c.occupants[choice.seat] = other.id
    }
    c.occupants[0] = u.id
    u.aboard = { craft: o.id, seat: 0, pilot: true }
  } else {
    c.occupants[choice.seat] = u.id
    u.aboard = { craft: o.id, seat: choice.seat, pilot: choice.pilot }
  }
  if (u.aboard.pilot) c.pilot = u.id
  sideOnEntry(c, u.side)
  u.running = false
  u.crouched = false
  u.turnTo = null
  // A closed vehicle hides its passengers from the soldiers' sight (FUN_005375c0: out of the
  // lists 8 and 0x10).
  if (!c.open) u.unlisted = true
  if (u.kit) {
    u.kit.aboard = {
      element: o.id,
      exit:
        (c.type & CRAFT_TYPE.raft) !== 0
          ? 'BARCA'
          : (c.type & CRAFT_TYPE.staticGun) !== 0
            ? 'NIDO'
            : 'CAMION',
      allowed: [
        ...((o.masks.use & DIVE_OUT_USE) !== 0 ? (['TRAJEBUZO'] as const) : []),
        ...(c.canShoot ? (['MIRILLA'] as const) : []),
      ],
    }
    setPosture(u.kit, false)
  }
  followCraft(w, u, u.aboard)
  u.prevX = u.x
  u.prevY = u.y
  u.prevZ = u.z
}

/**
 * A passenger goes with its vehicle (FUN_00538c60): its point, facing and sector are the
 * vehicle's; it plays its seat's `.ANIMACION` (EMBARCADO: the marine rows as the raft goes, by
 * the distance, as his sequence has an `a`). It is drawn on its seat by the vehicle's
 * acVehDescubierto (FUN_0053b800), which the engine does (`seatPose`).
 */
export function followCraft(w: Sim, u: Unit, aboard: Aboard): void {
  const o = w.object(aboard.craft)
  const seat = o?.craft?.seats[aboard.seat]
  if (!o || !seat) return
  const travelled = Math.hypot(o.x - u.x, o.y - u.y)
  u.x = o.x
  u.y = o.y
  u.z = o.z
  u.angle = o.angle
  u.heading = o.angle
  u.sector = o.sector
  const name = seat.animation && seatAnimation(u, o, seat.animation)
  u.pose = name ? { name, speed: 1 } : null
  if (u.pose) playPose(u, travelled)
}

/**
 * The seat's `.ANIMACION` the passenger plays (null if its ANM has none). At a machine-gun nest
 * that fires, or while its gunner has it fire (acMetrallero's state 5: `+0x7c`, the seat's
 * animation and DISPARAR, CABO's CANONERODISPARAR), the firing one: OURS for a commando at it,
 * whose ANM has `<animation>DISPARA` (MECANIC's CANONERODISPARA).
 */
function seatAnimation(u: Unit, o: WorldObject, animation: string): string | null {
  const firing = (u.gunner && gunnerFiring(u.gunner)) || (o.nest && nestFiring(o.nest))
  if (firing) {
    const fire = [`${animation}DISPARAR`, `${animation}DISPARA`].find((n) => u.sequences[n])
    if (fire) return fire
  }
  return u.sequences[animation] ? animation : null
}

/** The vehicle a passenger is in, with its state. */
export function craftOf(w: Sim, aboard: Aboard): { o: WorldObject; c: CraftState } | null {
  const o = w.object(aboard.craft)
  return o?.craft ? { o, c: o.craft } : null
}

/**
 * An order to a commando in a vehicle (auUsarVehiculo's method 4): a tap on the map makes its
 * pilot drive there (`+0x58`, at `.NORMALVEL`; a run, at `.FASTVEL`); stopping stops it. A
 * passenger's taps, and anything else, do nothing.
 */
export function aboardOrder(w: Sim, u: Unit, aboard: Aboard, command: Command): void {
  const craft = craftOf(w, aboard)
  if (!craft || !aboard.pilot) return
  const { c, o } = craft
  // At a machine-gun nest, auUsarVehiculo's tap (FUN_004340c0, the habitáculo's flags 5) is
  // MSGA_TORRETA_APUNTA to the nest: it turns there and fires a burst.
  if (o.nest) {
    if (command.type === 'moveTo') {
      const sector = locate(w.mesh, command.x, command.y, o.z)
      const z = sector >= 0 ? sectorZ(w.mesh.sectors[sector]!, command.x, command.y) : o.z
      nestFire(o.nest, [command.x, command.y, z])
    }
    return
  }
  // A patrol's messages go straight to the motor of the vehicle it is in (FUN_005163f0:
  // MSGO_MOTOR_GOTO + MSGO_MOTOR_SETVEL; MSGO_MOTOR_PARAR to turn), not through auUsarVehiculo.
  if (command.type === 'moveTo' && command.direct) {
    c.order = null
    vehicleGoTo(c.vehicle, o, command.x, command.y)
    if (command.speed !== undefined) vehicleSetSpeed(c.vehicle, command.speed)
    return
  }
  if (command.type === 'moveTo')
    c.order = { x: command.x, y: command.y, speed: command.run ? c.fastSpeed : c.normalSpeed }
  else if (command.type === 'stop') {
    c.order = null
    vehicleStop(c.vehicle)
  }
}
