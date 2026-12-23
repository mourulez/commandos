// The physics' list (`[0x7b72f0]+0x218`, `CHOC` in `.LISTAS`): who is in it, and in what order the
// contacts' pass takes them. See docs/motor/obstaculos-choq.md.

import type { WorldObject } from '../objects'
import { inContacts, inPhysics } from './bodies'
import type { Sim } from './internals'
import type { Unit } from './unit'
import { type VehicleBody, vehicleBodies } from './vehicles/hulls'

/** One of the list: a character, a barrel or a trap, or a vehicle (the patrol boat too). */
export type Listed =
  | { kind: 'unit'; id: string; unit: Unit }
  | { kind: 'object'; id: string; object: WorldObject }
  | { kind: 'vehicle'; id: string; vehicle: VehicleBody }

/**
 * The list as the mission leaves it: FUN_005aa0f0 puts each element in it as it makes it, in
 * the order of `.ELEMENTOS`, the patrols' at the end. `unitsBefore`, how many of the units the
 * mission makes before each object (`ObjectInit.unitsBefore`). Whoever starts out of it (the
 * pilot in his vehicle, what a commando carries) leaves its gap (INFERRED: they are put in, and
 * then taken out; it has not been read when).
 */
export function loadPhysics(w: Sim, unitsBefore: readonly number[]): void {
  const order: string[] = []
  const object = (o: WorldObject, i: number, units: number) => {
    if (unitsBefore[i] === units && canBeListed(o)) order.push(`obj:${o.id}`)
  }
  w.units.forEach((u, units) => {
    w.objects.forEach((o, i) => object(o, i, units))
    order.push(`unit:${u.id}`)
  })
  w.objects.forEach((o, i) => object(o, i, w.units.length))
  const bodies = physicsBodies(w)
  w.physicsOrder = order.map((id) => (bodies.has(id) ? id : null))
}

/** The objects that go into the list at some time: `inContacts`, `vehicleBodies`. */
function canBeListed(o: WorldObject): boolean {
  return o.kind === 'barrel' || o.kind === 'trap' || (o.craft !== null && !o.nest)
}

/**
 * The list now, in its order. It is the one place where they go in and out of it: whoever is no
 * longer a body of the physics (`inPhysics`, `inContacts`, `vehicleBodies`) leaves a gap
 * (FUN_00619940), and whoever is one again takes the first gap, or the end if there is none
 * (FUN_00619830). OURS: once a tick, before the contacts' pass, which is all that reads it; in
 * the game, at the moment.
 */
export function physicsList(w: Sim): Listed[] {
  const bodies = physicsBodies(w)
  const order = w.physicsOrder
  order.forEach((id, i) => {
    if (id !== null && !bodies.has(id)) order[i] = null
  })
  const listed = new Set(order)
  for (const id of bodies.keys()) {
    if (listed.has(id)) continue
    const gap = order.indexOf(null)
    order[gap < 0 ? order.length : gap] = id
  }
  return order.flatMap((id) => (id === null ? [] : [bodies.get(id)!]))
}

/** The bodies of the physics, by their id: the route follower's (`Obstacle.id`). */
function physicsBodies(w: Sim): Map<string, Listed> {
  const bodies = new Map<string, Listed>()
  for (const unit of w.units) {
    const id = `unit:${unit.id}`
    if (!unit.vehicle && inPhysics(unit)) bodies.set(id, { kind: 'unit', id, unit })
  }
  for (const object of w.objects) {
    const id = `obj:${object.id}`
    if (inContacts(object)) bodies.set(id, { kind: 'object', id, object })
  }
  for (const vehicle of vehicleBodies(w)) {
    bodies.set(vehicle.id, { kind: 'vehicle', id: vehicle.id, vehicle })
  }
  return bodies
}
