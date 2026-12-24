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
import { closestOnSegment, containsPoint, locate, type Point, sectorZ } from '../../nav/navMesh'
import { nestFire, nestFiring } from '../../nest'
import { findPath } from '../../nav/path'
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
import { walkTo } from '../walking/route'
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

/** `UseAction.state` on the second walk to the raft (`walkToExit`; the first is the game's 2). */
const SECOND_WALK = 3

/** The sector types of land, the ones FUN_00538de0 looks for round a vehicle (0 and 2). */
export const LAND_TYPES: ReadonlySet<number> = new Set([0, 2])
/** The same with shallow water (1), which it looks for the second time. */
const SHORE_TYPES: ReadonlySet<number> = new Set([0, 1, 2])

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
 * FUN_00538de0: a point by the shore round a vehicle, `d` from its centre. For each edge of its
 * sector into one of `types`, in edge order, the first of `shoreCandidates` that lies in that
 * sector, within 35 in height of the vehicle (FUN_00537d70), and `fits`. The edges are the
 * sector's own, whatever a walker can cross: the raft floats in deep water too, a sector without
 * portals. Null: there is none.
 */
export function shorePoint(
  w: Sim,
  o: WorldObject,
  d: number,
  types: ReadonlySet<number>,
  fits: (x: number, y: number, z: number) => boolean = () => true,
): [number, number] | null {
  const sector = w.mesh.sectors[o.sector]
  if (!sector) return null
  for (const [e, to] of sector.neighbours.entries()) {
    const behind = w.mesh.sectors[to]
    if (!behind || !types.has(behind.typeId)) continue
    const p = sector.points[e]!
    const q = sector.points[(e + 1) % sector.points.length]!
    for (const [x, y] of shoreCandidates(o, p, q, d)) {
      if (!containsPoint(behind.points, x, y)) continue
      const z = sectorZ(behind, x, y)
      if (Math.abs(z - o.z) <= 35 && fits(x, y, z)) return [x, y]
    }
  }
  return null
}

/**
 * MSGA_POS_SUBIDA (FUN_005392e0): where a commando on foot goes to get into the vehicle. The
 * raft's, the vehicle's radius from its centre: by the shore (`shorePoint`); if there is no such
 * point, by the shallow water too; and if there is none either, its very centre. There always is
 * one, so the game never refuses: a centre where nobody can stand is moved to the nearest shore
 * (`correctDestination`), and it gets in as soon as it touches the raft (`stepBoard`).
 */
export function boardingPoint(w: Sim, u: Unit, o: WorldObject): [number, number] {
  const c = o.craft
  if (c && !isRaft(c)) return besideHull(u, o, c)
  const d = c?.vehicle.radius ?? o.radius
  return shorePoint(w, o, d, LAND_TYPES) ?? shorePoint(w, o, d, SHORE_TYPES) ?? [o.x, o.y]
}

/**
 * The commando walks to the boarding point, in the sector it has at the vehicle's height. OURS, for
 * the raft: if that walk is not possible, or ends too far from the raft to get in, it walks to a
 * point it could get out at (`walkToExit`). The game leaves it on the shore, whose nearest point
 * to the raft may even be across the water.
 */
export function walkToBoard(w: Sim, u: Unit, o: WorldObject, [x, y]: [number, number]): void {
  const sector = locate(w.mesh, x, y, o.z)
  const found = walkTo(w, u, x, y, false, undefined, sector >= 0 ? sector : undefined)
  const c = o.craft
  if (!c || !isRaft(c) || (!found && besideCraft(u, o, c))) return
  const [ex, ey] = u.destination ?? [u.x, u.y]
  if (!found || Math.hypot(ex - o.x, ey - o.y) > exitDistance(u, c)) walkToExit(w, u, o, c)
}

/**
 * The commando walks to the nearest point it could get out of the raft at (`exitDistance` from its
 * centre, every 3°) that it can walk to. Returns whether there is one; if not, the walk under way
 * goes on.
 */
function walkToExit(w: Sim, u: Unit, o: WorldObject, c: CraftState): boolean {
  const d = exitDistance(u, c)
  const points = Array.from({ length: 120 }, (_, k): Point => {
    const a = (k * 3 * Math.PI) / 180
    return [o.x + Math.cos(a) * d, o.y + Math.sin(a) * d]
  })
  const far = ([x, y]: Point) => Math.hypot(x - u.x, y - u.y)
  // One search a sector: if there is no way to it, there is none to its other points either.
  const cut = new Set<number>()
  for (const [x, y] of points.sort((a, b) => far(a) - far(b))) {
    const sector = locate(w.mesh, x, y, o.z)
    if (cut.has(sector) || !standsAt(w, x, y, o.z)) continue
    if (findPath(w.mesh, [u.x, u.y], u.sector, [x, y], sector)) {
      walkTo(w, u, x, y, false, undefined, sector)
      return true
    }
    cut.add(sector)
  }
  return false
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
 * auUsar on its way to a vehicle (FUN_00432c60, state 2): as soon as it touches it, wherever it was
 * walking to, it gets in (`board`; ClassAcUsaHabitaculo takes MSGA_COLISION_DINAMICA with its
 * vehicle, `0x53adb0` → FUN_005393c0, FUN_00538530). It is asked right after the character's own
 * step, before the contacts' pass turns it away. Until then it asks MSGA_POS_SUBIDA every tick and,
 * if the raft has moved, walks to the new point (OURS: not a hull's, whose point is ours,
 * `besideHull`). If the vehicle can no longer be got into, it gives up silently. The walk over
 * without touching it, it gives up saying NM (it could not get there, as the game's walks say when
 * they fail). OURS, before that:
 * - near the boarding point it gets in (a hull's is just out of it);
 * - into the raft, decided by the user: `besideCraft`, it gets in once the walk is over or stops
 *   bringing it nearer; and out of reach, it makes a second walk (`walkToExit`).
 * Returns whether it is over.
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
  const raft = isRaft(o.craft)
  if (raft) {
    const now = boardingPoint(w, u, o)
    if (now[0] !== point[0] || now[1] !== point[1]) {
      point = now
      use.board = now
      use.state = 2
      walkToBoard(w, u, o, now)
    }
  }
  const walking = u.path.length > 0
  if (raft && besideCraft(u, o, o.craft)) {
    const before = Math.hypot(u.prevX - o.x, u.prevY - o.y)
    if (walking && Math.hypot(u.x - o.x, u.y - o.y) <= before) return false
    endOrder(u)
    board(w, u, o, o.craft)
    return true
  }
  if (walking) return false
  if (Math.hypot(point[0] - u.x, point[1] - u.y) <= BOARD_REACH + u.radius) board(w, u, o, o.craft)
  else if (raft && use.state === 2 && walkToExit(w, u, o, o.craft)) {
    use.state = SECOND_WALK
    return false
  } else say(w, u, 'NM')
  return true
}

/**
 * The commando is close enough to the raft to get in without touching it: as far as it gets out of
 * it (`exitDistance`), a radius more or less, within 35 in height. OURS, decided by the user: the
 * game asks for a gap of 2 once the walk is over (FUN_0055aca0, `inReach`), so a commando it has
 * put on the shore from a raft in deep water could not always get back in.
 */
function besideCraft(u: Unit, o: WorldObject, c: CraftState): boolean {
  const d = exitDistance(u, c) + u.radius
  return Math.hypot(o.x - u.x, o.y - u.y) <= d && Math.abs(o.z - u.z) <= 35
}

const isRaft = (c: CraftState) => (c.type & CRAFT_TYPE.raft) !== 0

/** FUN_00539400: how far from the vehicle's centre a passenger gets out. */
export const exitDistance = (u: Unit, c: CraftState) => 2 * u.radius + c.vehicle.radius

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
