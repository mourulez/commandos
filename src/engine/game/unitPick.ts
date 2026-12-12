// Which character or object a tap lands on: the body drawn on the screen, not only the point under
// its feet, so a finger on a soldier's head picks it too.

import { lying, type WorldObject } from '@/sim/objects'
import type { Command, Unit } from '@/sim/world'
import { PROJECTION_Y_SCALE, worldToScreen } from '../map/projection'

/** Half the width of the body that takes a tap, at least (map pixels). */
const PICK_HALF_WIDTH = 12
/** How far above the feet the body takes a tap (map pixels): a standing soldier's sprite. */
const PICK_HEIGHT = 44
/** The same for an object on the ground: the decoy's sprite is 14 pixels high (SEGNUELO.ANM). */
export const OBJECT_PICK_HEIGHT = 16
/** The same for a barrel: its sprite is 24 pixels high, 22 of them above its feet (BARRIL.ANM). */
export const BARREL_PICK_HEIGHT = 24

/**
 * The same for the truck: its `.BOXSELECCIONREL [ -35 -35 70 60 ]` is 60 high (CAMION_V.MAC); its
 * sprite, some 85.
 */
export const VEHICLE_PICK_HEIGHT = 60

/** The same for a body on the ground: lying, it is about as high as a barrel (MUERTE1). */
export const BODY_PICK_HEIGHT = 24

/** What can be tapped: a body standing on the map. */
export interface Pickable {
  x: number
  y: number
  z: number
  radius: number
}

/**
 * The thing whose body is under the map pixel (`mx`, `my`), the one whose middle is nearest if
 * several are; null if none. `accept` leaves some out (the selected one, the ones that are not
 * shown…); `height` is how far above the feet the body takes a tap, the same for all or each one's.
 */
export function unitAt<T extends Pickable = Unit>(
  units: readonly T[],
  mx: number,
  my: number,
  accept: (unit: T) => boolean = () => true,
  pickHeight: number | ((unit: T) => number) = PICK_HEIGHT,
): T | null {
  let best: T | null = null
  let bestDistance = Infinity
  for (const unit of units) {
    if (!accept(unit)) continue
    const height = typeof pickHeight === 'number' ? pickHeight : pickHeight(unit)
    const [fx, fy] = worldToScreen(unit.x, unit.y, unit.z)
    const halfWidth = Math.max(unit.radius, PICK_HALF_WIDTH)
    const below = unit.radius * PROJECTION_Y_SCALE
    if (Math.abs(mx - fx) > halfWidth || my < fy - height || my > fy + below) continue
    const d = Math.hypot(mx - fx, my - (fy - height * 0.5))
    if (d < bestDistance) {
      bestDistance = d
      best = unit
    }
  }
  return best
}

/**
 * The object lying on the map under the map pixel (`mx`, `my`): shown, not carried and not a bomb
 * that has exploded.
 */
export function objectAt(objects: readonly WorldObject[], mx: number, my: number) {
  return unitAt(objects, mx, my, lying, (o) =>
    o.kind === 'barrel'
      ? BARREL_PICK_HEIGHT
      : o.kind === 'vehicle'
        ? VEHICLE_PICK_HEIGHT
        : OBJECT_PICK_HEIGHT,
  )
}

/** How high a character takes a tap: standing, or lying on the ground once it has fallen. */
export function characterPickHeight(unit: Unit): number {
  return unit.death && unit.death.phase !== 'dying' ? BODY_PICK_HEIGHT : PICK_HEIGHT
}

/**
 * The character under the map pixel that a verb aims at: alive or dead (the hand takes the
 * bodies; the knife leaves them out in the world), but not a body carried on somebody's back.
 */
export function targetAt(
  units: readonly Unit[],
  mx: number,
  my: number,
  accept: (unit: Unit) => boolean = () => true,
): Unit | null {
  return unitAt(
    units,
    mx,
    my,
    (u) => u.holder === null && !u.aboard && !u.house && accept(u),
    characterPickHeight,
  )
}

/**
 * The soldier the eye shows under the map pixel: one that sees and is alive (a dead one has no
 * vision), never a commando.
 */
export function eyeAt(
  units: readonly Unit[],
  commandos: readonly Unit[],
  mx: number,
  my: number,
): Unit | null {
  return unitAt(units, mx, my, (u) => u.vision !== null && !u.death && !commandos.includes(u))
}

/** Whether the commando has its weapon out: its PISTOLA (a `held` verb) running. */
export const hasWeaponOut = (u: Unit) =>
  u.kit?.running === 'PISTOLA' && u.verb !== null && u.verb.phase !== 'end'

/**
 * A tap on the map with the pistol out (docs/motor/disparo.md): a shot from each selected
 * commando that has it out, at the character under the tap (alive or dead, a commando too, as
 * the game does not look; not itself, nor a body carried; `accept` leaves the hidden ones out) or
 * the object there, and at the point on the ground `point`. Empty when none has it out: the tap
 * is not a shot.
 */
export function shotOrders(
  selected: readonly Unit[],
  units: readonly Unit[],
  objects: readonly WorldObject[],
  mx: number,
  my: number,
  point: readonly [number, number],
  accept: (unit: Unit) => boolean = () => true,
): Command[] {
  const object = objectAt(objects, mx, my)?.id ?? null
  return selected.filter(hasWeaponOut).map((shooter) => {
    const hit = targetAt(units, mx, my, (u) => u !== shooter && accept(u))
    return {
      type: 'verb',
      unit: shooter.id,
      verb: 'PISTOLA',
      target: { x: point[0], y: point[1], unit: hit?.id ?? null, object },
    }
  })
}
