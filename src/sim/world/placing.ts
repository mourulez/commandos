// Putting an object or a body down on the map: where it fits, and out of its container.

import { ladderWall } from '../ladder'
import { locate, sectorZ, wallContact } from '../nav/navMesh'
import {
  type Body,
  DROP_ANGLES,
  dropPoint,
  leaveContainer,
  onWater,
  placeLadder,
  solidWhenPut,
  stepObject,
  type WorldObject,
} from '../objects'
import { isSolid } from './bodies'
import { waterMesh } from './ground'
import type { Sim } from './internals'
import { SEQ } from './poses'
import type { Unit } from './unit'
import { vehicleAt } from './vehicles/hulls'
import { endOrder } from './walking/motor'

/** Puts an object on the map at the start: on its sector, at its height. */
export function placeObject(w: Sim, o: WorldObject): void {
  if (o.holder !== null) {
    stepObject(o, w.unit(o.holder) ?? null)
    return
  }
  if (o.ladder) {
    const { high, low } = o.ladder.params
    const wall = ladderWall(w.mesh, high, low)
    if (wall) {
      placeLadder(o, wall, locate(w.mesh, wall.x, wall.y, wall.z))
      return
    }
    placeLadder(o, null, -1)
  }
  o.sector = locate(w.mesh, o.x, o.y)
  const s = w.mesh.sectors[o.sector]
  o.z = o.prevZ = s ? sectorZ(s, o.x, o.y) : 0
}

/**
 * FUN_00559ed0's check: where the object would stand, put down by `u` at `angle` (`dropPoint`),
 * if it fits there: a sector it can be on, less than 20 above or below the commando. The decoy
 * needs ground a walker can stand on and its body clear of the walls; the raft (`onWater`) water
 * under its centre, and its body clear of the CHOQ obstacles, the vehicles and the characters
 * (`solidWhenPut`), but not of the shore: thrown from the bank it overlaps it, as MAPA0000 puts
 * it, 41 from where the marine stands. `solid` is FUN_00559ed0's last argument: the raft's
 * action passes 1, the decoy's 0, and the barrel's tries 1 and then 0; AuGarfio's, 0, for a
 * body. `water`: it goes on water (`onWater`). INFERRED: the game asks its physics
 * (FUN_00440d90) and the sector (FUN_006122c0) in ways not read in full.
 */
export function fitsAt(
  w: Sim,
  u: Unit,
  o: Body,
  angle: number,
  solid: boolean,
  water: boolean,
): { point: [number, number, number]; sector: number } | null {
  const [x, y] = dropPoint(u, o, angle)
  const mesh = water ? waterMesh(w) : w.mesh
  const sector = locate(mesh, x, y, u.z)
  const s = mesh.sectors[sector]
  if (!s?.walkable || (water && !s.water)) return null
  const z = sectorZ(s, x, y)
  if (Math.abs(z - u.z) >= 20) return null
  if (!water && wallContact(mesh, x, y, z, o.radius, sector, sector)) return null
  if (solid) {
    if (w.obstacles?.contact(x, y, z, o)) return null
    if (vehicleAt(w, { x, y, z, radius: o.radius, height: o.height })) return null
    for (const other of w.units) {
      if (!isSolid(other)) continue
      const reach = other.radius + o.radius
      if ((other.x - x) ** 2 + (other.y - y) ** 2 >= reach * reach) continue
      if (other.z <= z + o.height && z < other.z + other.height) return null
    }
  }
  return { point: [x, y, z], sector }
}

/** The object out of its container, standing at `place` (MSGA_SALIDADECONTENEDOR). */
export function putAt(
  o: WorldObject,
  place: { point: [number, number, number]; sector: number },
): void {
  const [x, y, z] = place.point
  o.x = o.prevX = x
  o.y = o.prevY = y
  o.z = o.prevZ = z
  o.sector = place.sector
  leaveContainer(o)
}

/**
 * FUN_00559ed0: the object, in `u`'s container, put down `turn` degrees from its facing, if it
 * fits there (`fitsAt`). It leaves the container (MSGA_SALIDADECONTENEDOR, `leaveContainer`)
 * hidden (FUN_00559340(0)): the action that put it down shows it when it is done. Returns the
 * angle it went to, or null.
 */
export function placeAhead(w: Sim, u: Unit, o: WorldObject, turn: number): number | null {
  const angle = (((u.angle + turn) % 360) + 360) % 360
  const place = fitsAt(w, u, o, angle, solidWhenPut(o), onWater(o))
  if (!place) return null
  putAt(o, place)
  o.shown = false
  return angle
}

/**
 * FUN_0042e820 and FUN_004303b0: `o`, in the commando's container, put down in the first of the
 * 16 directions of the decoy where it fits (FUN_00559ed0 with its last argument 0: only the
 * ground and the walls), hidden. The commando turns to it (MSGO_MOTOR_SETANG) and its walk
 * stops; the object's motor gets MSGO_MOTOR_BORRAFISICA, which has nothing to clear here.
 * Returns the angle it went to, or null.
 */
export function putAhead(w: Sim, u: Unit, o: WorldObject): number | null {
  for (const turn of DROP_ANGLES) {
    const angle = placeAhead(w, u, o, turn)
    if (angle === null) continue
    endOrder(u)
    u.turnTo = angle
    return angle
  }
  return null
}

/** How long PONEBOMBA lasts (`bicho+0x3d0`): 14 ticks in ARTIFIC.ANM, 0 without it. */
export function placeTicks(u: Unit): number {
  return Math.trunc(Math.abs(u.sequences[SEQ.placeBomb]?.duration ?? 0))
}
