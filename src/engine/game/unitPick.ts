// Which character or object a tap lands on, as the game picks what is under the cursor
// (FUN_0061c610 → FUN_00618f60): each one of its selection list takes the pixels of its box on the
// screen (`bicho+0xe8`…`+0xf4`), and of those whose box holds the pixel, the one in front (the
// greatest world y, `+0xc`) wins. The box (FUN_0055c370) is the one its macro gives,
// `.BOXSELECCIONREL [ x y ancho alto ]`, around its point on the screen (the truck's, the houses'),
// or else the rectangle of the sprite it is drawn with. The engine knows both: `boxOf` gives each
// one's as it was last drawn (LiveUnitView.pickBox), null if it is not drawn.

import { misGet } from '@/formats/mis'
import type { MissionEntity } from '@/formats/entities'
import { lying, type WorldObject } from '@/sim/objects'
import { isGunVerb, type Command, type GunVerb, type Unit } from '@/sim/world'

/** A box on the map, in map pixels: from (x, y), `width` × `height`. */
export interface PickBox {
  x: number
  y: number
  width: number
  height: number
}

/** Each one's box as it is drawn now; null if it is not drawn (it cannot be tapped). */
export type BoxOf<T> = (thing: T) => PickBox | null

/** `.BOXSELECCIONREL [ x y ancho alto ]` of the entity (FUN_0055aa20), or null if it has none. */
export function selectionBoxOf(
  entity: MissionEntity,
): readonly [number, number, number, number] | null {
  const v = misGet(entity.tree, 'BOXSELECCIONREL')
  if (!Array.isArray(v) || v.length < 4) return null
  const [x, y, w, h] = v
  return typeof x === 'number' &&
    typeof y === 'number' &&
    typeof w === 'number' &&
    typeof h === 'number'
    ? [x, y, w, h]
    : null
}

/**
 * The thing whose box holds the map pixel (`mx`, `my`), the one in front (the greatest world y) if
 * several do, the first of them if they are level (FUN_00618f60); null if none. `accept` leaves
 * some out (the selected one, the ones that are not shown…).
 */
export function unitAt<T extends { y: number }>(
  things: readonly T[],
  mx: number,
  my: number,
  boxOf: BoxOf<T>,
  accept: (thing: T) => boolean = () => true,
): T | null {
  let best: T | null = null
  for (const thing of things) {
    if (!accept(thing)) continue
    const box = boxOf(thing)
    if (!box) continue
    if (mx < box.x || mx >= box.x + box.width || my < box.y || my >= box.y + box.height) continue
    if (!best || thing.y > best.y) best = thing
  }
  return best
}

/**
 * The object lying on the map under the map pixel (`mx`, `my`): shown, not carried and not a bomb
 * that has exploded.
 */
export function objectAt(
  objects: readonly WorldObject[],
  mx: number,
  my: number,
  boxOf: BoxOf<WorldObject>,
) {
  return unitAt(objects, mx, my, boxOf, lying)
}

/**
 * The character under the map pixel that a verb aims at: alive or dead (the hand takes the
 * bodies; the knife leaves them out in the world), but not a body carried on somebody's back.
 */
export function targetAt(
  units: readonly Unit[],
  mx: number,
  my: number,
  boxOf: BoxOf<Unit>,
  accept: (unit: Unit) => boolean = () => true,
): Unit | null {
  return unitAt(
    units,
    mx,
    my,
    boxOf,
    (u) => u.holder === null && !u.aboard && !u.house && accept(u),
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
  boxOf: BoxOf<Unit>,
): Unit | null {
  return unitAt(
    units,
    mx,
    my,
    boxOf,
    (u) => u.vision !== null && !u.death && !commandos.includes(u),
  )
}

/**
 * The weapon the commando has out: its PISTOLA or METRALLETA (`held` verbs) running; null
 * without one.
 */
export function weaponOut(u: Unit): GunVerb | null {
  const running = u.kit?.running
  if (!running || !isGunVerb(running) || u.verb === null || u.verb.phase === 'end') return null
  return running
}

/** Whether the commando has a weapon out (`weaponOut`). */
export const hasWeaponOut = (u: Unit) => weaponOut(u) !== null

/**
 * A tap on the map with a weapon out (docs/motor/disparo.md): a shot from each selected
 * commando that has one out, with its weapon's verb, at the character under the tap (alive or
 * dead, a commando too, as the game does not look; not itself, nor a body carried; `accept`
 * leaves the hidden ones out) or the object there, and at the point on the ground `point`. Empty
 * when none has one out: the tap is not a shot.
 */
export function shotOrders(
  selected: readonly Unit[],
  units: readonly Unit[],
  objects: readonly WorldObject[],
  mx: number,
  my: number,
  point: readonly [number, number],
  boxes: { units: BoxOf<Unit>; objects: BoxOf<WorldObject> },
  accept: (unit: Unit) => boolean = () => true,
): Command[] {
  const object = objectAt(objects, mx, my, boxes.objects)?.id ?? null
  return selected.flatMap((shooter): Command[] => {
    const verb = weaponOut(shooter)
    if (!verb) return []
    const hit = targetAt(units, mx, my, boxes.units, (u) => u !== shooter && accept(u))
    return [
      {
        type: 'verb',
        unit: shooter.id,
        verb,
        target: { x: point[0], y: point[1], unit: hit?.id ?? null, object },
      },
    ]
  })
}
