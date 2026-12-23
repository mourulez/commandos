// Who takes up room on the map: the physics' list, the ones others bump into, and when two bodies
// touch.

import { type Body, lying, type WorldObject } from '../objects'
import type { Sim } from './internals'
import type { Unit } from './unit'

/**
 * Whether others bump into it: not a body (ClassAcMuerte takes it out of the physics' list,
 * FUN_00619940, once it is one), not in a container and not `gone`. A camouflaged one is out of that
 * list too (`inPhysics`).
 */
export function isSolid(u: Unit): boolean {
  if (u.gone || u.holder !== null) return false
  return u.aboard === null && u.house === null && u.death?.phase !== 'body'
}

/**
 * Whether the character is in the physics' list (`[0x7b72f0]+0x218`, `CHOC` in `.LISTAS`, bit 2
 * of `bicho+0x38`; FUN_00619830 puts it in, FUN_00619940 takes it out), the one the contacts'
 * pass goes through: on the map (`isSolid`: not a body, ClassAcMuerte takes it out once it is one;
 * not in a vehicle, FUN_005375c0; INFERRED, not in a house) and not camouflaged
 * (ClassAUCamuflarse takes it out, FUN_004234c0). The dying, still falling, are in it.
 */
export function inPhysics(u: Unit): boolean {
  return isSolid(u) && !u.camouflaged
}

/** The two cylinders overlap (FUN_0043f4a0 → FUN_0043e170): in the plane, and in height. */
export function touching(u: Unit, o: Body): boolean {
  const reach = u.radius + o.radius
  if ((u.x - o.x) ** 2 + (u.y - o.y) ** 2 >= reach * reach) return false
  return o.z <= u.z + u.height && u.z < o.z + o.height
}

/** The bodies of `list` that `u` overlaps (`touching`), in its order. */
export function touchedBy<T extends Body>(u: Unit, list: readonly T[]): T[] {
  return list.filter((o) => touching(u, o))
}

/** Another character, on the map and solid, overlaps a commando's body at (x, y, z). */
export function unitAt(w: Sim, x: number, y: number, z: number, u: Unit): boolean {
  return w.units.some((other) => {
    if (other === u || !isSolid(other)) return false
    const reach = other.radius + u.radius
    if ((other.x - x) ** 2 + (other.y - y) ** 2 >= reach * reach) return false
    return other.z <= z + u.height && z < other.z + other.height
  })
}

/**
 * The objects of the physics' list the characters can touch, as solid bodies without a
 * simulator: the barrels (BARRIL.MAC) and the traps (CEPO.MAC), on the map (`lying`). Both have
 * `CHOC` in their `.LISTAS` and no `.NOSOLIDO`; the bombs (BOMBAACT, BOMBARET), the decoy
 * (SEGNUELO) and the MIS houses (CASA) are FL_NOSOLIDO. NOT DONE: the vehicles, which have a
 * simulator of their own.
 */
export function inContacts(o: WorldObject): boolean {
  return (o.kind === 'barrel' || o.kind === 'trap') && lying(o) && !o.removed
}
