// Which character or object a tap lands on, as the game picks what is under the cursor
// (FUN_0061c610 → FUN_00618f60): each one of its selection list takes the pixels of its box on the
// screen (`bicho+0xe8`…`+0xf4`), and of those whose box holds the pixel, the one in front (the
// greatest world y, `+0xc`) wins. The box (FUN_0055c370) is the one its macro gives,
// `.BOXSELECCIONREL [ x y ancho alto ]`, around its point on the screen (the truck's; the houses',
// which have no sprite: `housePicks`), or else the rectangle of the sprite it is drawn with. The
// engine knows both: `boxOf` gives each one's as it was last drawn (LiveUnitView.pickBox), null if
// it is not drawn.

import { misGet } from '@/formats/mis'
import type { MissionEntity } from '@/formats/entities'
import { lying, type WorldObject } from '@/sim/objects'
import {
  aimableObject,
  aimableUnit,
  type Command,
  type GunVerb,
  isGunVerb,
  type Unit,
} from '@/sim/world'

import { screenAnchor } from '../map/entityPose'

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

/** Whether the entity is in the list `name` of its `.LISTAS` (SELE: the selection list). */
export function inList(entity: MissionEntity, name: string): boolean {
  const v = misGet(entity.tree, 'LISTAS')
  const names = Array.isArray(v) ? v : [v]
  return names.some((n) => typeof n === 'string' && n.toUpperCase() === name)
}

/**
 * A house a tap can find (an acCasa in the selection list, `.LISTAS SELE`): its point, where its
 * `.BOXSELECCIONREL` goes around (it has no sprite: the macro CASA has no `.GRAPH`).
 */
export interface HousePick {
  id: string
  x: number
  y: number
  z: number
  box: readonly [number, number, number, number]
}

/**
 * The houses of the mission that a tap finds: those with `.LISTAS SELE` and a
 * `.BOXSELECCIONREL` (not the BUNKER of MAPA0001, nor its CASA_CARCEL, which are not in the
 * selection list).
 */
export function housePicks(
  houses: readonly { id: string; entry: readonly [number, number, number] }[],
  entities: readonly MissionEntity[],
): HousePick[] {
  const byToken = new Map(entities.map((e) => [e.token, e]))
  return houses.flatMap((h) => {
    const e = byToken.get(h.id)
    const box = e && inList(e, 'SELE') ? selectionBoxOf(e) : null
    if (!e || !box) return []
    // Its point (`.XYZ`); without one, its door's.
    const [x, y, z] = e.position ?? h.entry
    return [{ id: h.id, x, y, z, box }]
  })
}

/** A house's box on the map: its `.BOXSELECCIONREL` around its point on the screen. */
export function houseBox(h: HousePick): PickBox {
  const [ax, ay] = screenAnchor(h.x, h.y, h.z)
  return { x: ax + h.box[0], y: ay + h.box[1], width: h.box[2], height: h.box[3] }
}

/**
 * An unrolled ladder's box on the map: the one it sets when it unrolls (`LadderObject.box`, its
 * `bicho+0x144`, FUN_00527170) around its point on the screen; the game takes it before the
 * sprite (FUN_0055c370). Null: none yet (rolled, it is taken by its sprite, if it has one).
 */
export function ladderPick(o: WorldObject): PickBox | null {
  const box = o.ladder?.box
  if (!box) return null
  const [ax, ay] = screenAnchor(o.x, o.y, o.z)
  return { x: ax + box[0], y: ay + box[1], width: box[2], height: box[3] }
}

/**
 * The element a plain tap at map pixel (`mx`, `my`) finds, an object lying on the map or a house
 * (`accept`: one standing), the one in front (the greatest world y), as the game's selection list
 * does with both (FUN_00618f60). Null: none.
 */
export function elementAt(
  objects: readonly WorldObject[],
  houses: readonly HousePick[],
  mx: number,
  my: number,
  boxOf: BoxOf<WorldObject>,
  accept: (house: HousePick) => boolean,
): { id: string; y: number } | null {
  const object = objectAt(objects, mx, my, boxOf)
  const house = unitAt(houses, mx, my, houseBox, accept)
  if (object && house) return house.y > object.y ? house : object
  return object ?? house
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
 * bodies; the knife leaves them out in the world), but not a body carried on somebody's back, nor
 * one in a vehicle or a house, save a gunner at its machine-gun nest (MSGA_ENTRA_EN_HABITACULO
 * puts a German at it in the selection list, FUN_00514320).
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
    (u) =>
      !u.gone && u.holder === null && (!u.aboard || u.gunner !== null) && !u.house && accept(u),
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
 * The weapon the commando has out: its verb (a `GunVerb`, all of them `held`) running; null without
 * one.
 */
export function weaponOut(u: Unit): GunVerb | null {
  const running = u.kit?.running
  if (!running || !isGunVerb(running) || u.verb === null || u.verb.phase === 'end') return null
  return running
}

/** Whether the commando has a weapon out (`weaponOut`). */
export const hasWeaponOut = (u: Unit) => weaponOut(u) !== null

/**
 * What a weapon finds under the map pixel (`mx`, `my`), as its cursor does (FUN_00598430,
 * docs/motor/mirilla.md §1.5): of the characters and the objects it can be aimed at (`aimableUnit`,
 * `aimableObject`) whose box holds the pixel, the one in front (the greatest world y). The bodies,
 * the raft, the decoy, the trap and the boat are not there for it: what is behind them is, or the
 * ground (both null). `accept` leaves some characters out (the shooter, the hidden ones).
 */
export function shotTarget(
  units: readonly Unit[],
  objects: readonly WorldObject[],
  mx: number,
  my: number,
  boxes: { units: BoxOf<Unit>; objects: BoxOf<WorldObject> },
  accept: (unit: Unit) => boolean = () => true,
): { unit: string | null; object: string | null } {
  const unit = unitAt(units, mx, my, boxes.units, (u) => aimableUnit(u) && accept(u))
  const object = unitAt(objects, mx, my, boxes.objects, (o) => aimableObject(o, units))
  if (unit && object && unit.y > object.y) return { unit: unit.id, object: null }
  return object ? { unit: null, object: object.id } : { unit: unit?.id ?? null, object: null }
}

/**
 * A tap on the map with a weapon out (docs/motor/disparo.md): a shot from each selected
 * commando that has one out, with its weapon's verb, at the element under the tap (`shotTarget`,
 * not itself) and at the point on the ground `point`. Empty when none has one out: the tap is not a
 * shot.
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
  return selected.flatMap((shooter): Command[] => {
    const verb = weaponOut(shooter)
    if (!verb) return []
    const hit = shotTarget(units, objects, mx, my, boxes, (u) => u !== shooter && accept(u))
    return [
      {
        type: 'verb',
        unit: shooter.id,
        verb,
        target: { x: point[0], y: point[1], ...hit },
      },
    ]
  })
}
