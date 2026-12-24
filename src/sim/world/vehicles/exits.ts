// Getting out of a vehicle: the verbs that do it, where, and leaving the seat.

import { type CraftState, exitCandidates, pastHull, sideOnExit } from '../../craft'
import { locate, sectorZ } from '../../nav/navMesh'
import { nestEmptied } from '../../nest'
import type { WorldObject } from '../../objects'
import { DIVE_SOUND } from '../../sound'
import { vehicleStop } from '../../vehicle'
import { endVerbAction, type VerbAction } from '../../verbAction'
import { say } from '../actions'
import { unitAt } from '../bodies'
import { standsAt, waterMesh } from '../ground'
import { stepHouseExit } from '../houses'
import type { Sim } from '../internals'
import { SEQ } from '../poses'
import type { Unit } from '../unit'
import type { VerbMechanic } from '../verbs/mechanic'
import { type Aboard, craftOf, exitDistance, LAND_TYPES, shorePoint } from './boarding'

/**
 * MSGO_MOTOR_GETVEL: the vehicle counts as stopped, and a commando gets out of it (auUsarVehiculo
 * method 11, FUN_00433f60), below this speed.
 */
const CRAFT_STILL = 0.01

/**
 * auUsarVehiculo gives way to the verb that gets out (method 10, FUN_004334c0): its pilot stops
 * the vehicle (MSGO_MOTOR_PARAR). The diving suit does the same (FUN_00433800).
 */
function startExit(w: Sim, u: Unit): void {
  const aboard = u.aboard
  const craft = aboard && craftOf(w, aboard)
  if (craft && aboard.pilot) {
    craft.c.order = null
    vehicleStop(craft.c.vehicle)
  }
}

/**
 * Getting out (auUsarVehiculo method 11, FUN_00433f60): it waits until the vehicle is still
 * (MSGO_MOTOR_GETVEL under CRAFT_STILL); then MSGA_PUEDO_BAJAR (FUN_0053a0d0) looks for where
 * (`exitPoint`). Found, it gets out there (FUN_005388a0); not found, it stays in and says IM
 * (OURS: MSGA_PUEDO_SALIR, FUN_00538790, only acts on the houses' habitáculos). With the diving
 * suit (FUN_00433800, MSG_PON_A_BUCEAR) it gets out onto the water and dives. Returns whether
 * the verb is over.
 */
function stepExit(w: Sim, u: Unit, action: VerbAction): boolean {
  if (u.house && action.verb === 'CASA') return stepHouseExit(w, u, action)
  const aboard = u.aboard
  const craft = aboard && craftOf(w, aboard)
  if (!aboard || !craft) {
    endVerbAction(action)
    return true
  }
  const last = craft.c.vehicle.lastStep
  if (Math.hypot(last.dx, last.dy) >= CRAFT_STILL) return false
  const dive = action.verb === 'TRAJEBUZO'
  const point = exitPoint(w, u, aboard, craft, dive)
  if (!point) {
    endVerbAction(action, 'IM')
    say(w, u, 'IM')
    return true
  }
  leaveCraft(w, u, aboard, false, point)
  if (!dive) {
    endVerbAction(action)
    return true
  }
  // MSG_PON_A_BUCEAR: ClassAuBucear starts on the water (`startDive`, without asking for
  // shallow water: it is already in it).
  u.diving = true
  u.unlisted = !u.seen
  u.pose = u.sequences[SEQ.dive] ? { name: SEQ.dive, speed: 1 } : null
  u.sound = DIVE_SOUND
  say(w, u, 'NM')
  action.phase = 'hold'
  return false
}

/**
 * FUN_00539400: where a passenger gets out, 2·its radius + the vehicle's from the centre (past a
 * polygonal hull, `pastHull`, two of its radii beyond it): the
 * first of `exitCandidates` (its seat's `.ANGULOSALIDA` first) that lies in a sector within 35
 * in height (FUN_00537d70) where the commando fits among the others (the physics' phase 0x10,
 * FUN_00440d90); with `.SALIDAATIERRA`, after its angle, the shore (FUN_00538de0, `shorePoint`).
 * OURS: the sector has to be one the commando can stand on (deep water is not), or, diving out,
 * one of water.
 */
export function exitPoint(
  w: Sim,
  u: Unit,
  aboard: Aboard,
  { o, c }: { o: WorldObject; c: CraftState },
  dive: boolean,
): { point: [number, number, number]; sector: number } | null {
  const mesh = dive ? waterMesh(w) : w.mesh
  const d = exitDistance(u, c)
  const seat = c.seats[aboard.seat]
  const hull = c.vehicle.hull
  const candidates = exitCandidates(o, o.angle, seat?.exitAngle ?? null, d).map(
    ([x, y]): [number, number] => {
      if (hull.length < 3) return [x, y]
      const [dx, dy] = pastHull(hull, o.angle, x - o.x, y - o.y, 2 * u.radius)
      return [o.x + dx, o.y + dy]
    },
  )
  if (c.toLand && !dive) {
    const shore = shorePoint(w, o, d, LAND_TYPES, (x, y, z) => !unitAt(w, x, y, z, u))
    if (shore) candidates.splice(seat?.exitAngle == null ? 0 : 1, 0, shore)
  }
  for (const [x, y] of candidates) {
    if (!standsAt(w, x, y, o.z, mesh)) continue
    const sector = locate(mesh, x, y, o.z)
    if (dive && !mesh.sectors[sector]!.water) continue
    const z = sectorZ(mesh.sectors[sector]!, x, y)
    if (unitAt(w, x, y, z, u)) continue
    return { point: [x, y, z], sector }
  }
  return null
}

/**
 * Out of the vehicle (FUN_005388a0): its seat is free, a pilot leaves it without a driver
 * (stopped), the vehicle's side may go back (`sideOnExit`), it is back in the lists and shown,
 * standing at `place` (or where the vehicle is, when it dies in it and there is nowhere else:
 * OURS), facing as the vehicle does.
 */
export function leaveCraft(
  w: Sim,
  u: Unit,
  aboard: Aboard,
  dying: boolean,
  place?: { point: [number, number, number]; sector: number },
): void {
  const craft = craftOf(w, aboard)
  if (craft) {
    const { c } = craft
    if (c.occupants[aboard.seat] === u.id) c.occupants[aboard.seat] = null
    if (c.pilot === u.id) {
      c.pilot = null
      c.order = null
      vehicleStop(c.vehicle)
    }
    // MSGA_SALIDA_DE_HABITACULO: empty, with NOSIGUECHIVANDO, back to its own side; a nest's
    // burst is over.
    sideOnExit(c)
    if (craft.o.nest) nestEmptied(craft.o.nest)
    place ??= exitPoint(w, u, aboard, craft, false) ?? undefined
  }
  u.aboard = null
  if (u.kit) u.kit.aboard = null
  u.pose = null
  u.unlisted = false
  if (place) {
    ;[u.x, u.y, u.z] = place.point
    u.sector = place.sector
  } else if (!dying) return
  u.prevX = u.x
  u.prevY = u.y
  u.prevZ = u.z
  u.path = []
  u.destination = null
}

/**
 * Getting out of a habitáculo: our verbs (the raft, the truck, a nest's gun, a house) and the
 * diving suit in a vehicle. Given up, it stays in (the vehicle stays stopped).
 */
export const EXIT: VerbMechanic = { start: startExit, step: stepExit, cancel: () => {} }
