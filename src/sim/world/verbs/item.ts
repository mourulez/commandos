// The object the commando unfolds and folds: the raft (ClassAUManejaItem).

import { MAX_TURN_PER_TICK } from '../../constants'
import { askToPickUp, enterContainer, inReach, namedLike, type WorldObject } from '../../objects'
import { endVerbAction, type VerbAction } from '../../verbAction'
import { isVerbId, setAvailable, slotOf, type VerbId } from '../../verbs'
import { say } from '../actions'
import { angleTo } from '../angles'
import type { Sim } from '../internals'
import { placeAhead } from '../placing'
import { requestPose } from '../poses'
import type { Unit, UnitInit } from '../unit'
import { endOrder } from '../walking/motor'
import type { VerbMechanic } from './mechanic'

/** What ClassAUManejaItem reads from the MIS (FUN_0042d710). */
export interface ItemHandler {
  /** `.OTOK` (`+0x28`): the start of its objects' names (BALSA). */
  readonly object: string
  /** `.ITTOK` (`+0x48`): its verb, which it shows and hides (IT_BALSA). */
  readonly verb: VerbId
  /** `.BICHOSOLTAR` (`+0x68`): the commando's animation to put it down (LANZABARCA). */
  readonly release: string
}

/** ClassAUManejaItem: the object of its `.OTOK`, the verb of its `.ITTOK`. */
export function bindItem(u: Unit, init: UnitInit): void {
  const item = init.kit?.item
  const verb = item?.verb.toUpperCase().replace(/^IT_/, '')
  if (u.kit && item && verb && isVerbId(verb) && slotOf(u.kit, verb))
    u.items = { object: item.object, verb, release: item.release }
}

/** The objects of its ClassAUManejaItem: the ones whose name starts with its `.OTOK`. */
function itemsOf(w: Sim, u: Unit): WorldObject[] {
  const handler = u.items
  return handler ? w.objects.filter((o) => namedLike(o, handler.object)) : []
}

/** How long its BICHOSOLTAR lasts (`bicho+0x3d0`, the length of the animation it asked for). */
function releaseTicks(u: Unit): number {
  return Math.trunc(Math.abs(u.sequences[u.items?.release ?? '']?.duration ?? 0))
}

/**
 * ClassAUManejaItem's start (method 12, FUN_0042e5c0), the raft's verb: only while it is idle
 * and not aboard anything (FUN_0042dc20; nobody boards yet). Then:
 * - one of its objects on the map within reach of the hand, with nobody on board (FUN_0042e380):
 *   it turns to it (MSGO_MOTOR_SETANG) and goes to state 4, to pick it up;
 * - otherwise one it carries (FUN_00557c40): state 6, with a first try straight ahead
 *   (FUN_0042dc90). Carrying none, it is over.
 */
export function startItem(w: Sim, u: Unit, action: VerbAction): void {
  const near = itemsOf(w, u).find((o) => o.holder === null && inReach(u, o))
  if (near) {
    endOrder(u)
    action.object = near.id
    u.turnTo = angleTo(u, near.x, near.y)
    action.state = 4
    return
  }
  if (!itemsOf(w, u).some((o) => o.holder === u.id)) {
    endVerbAction(action)
    return
  }
  action.state = 6
  action.ticks = 0
  action.angle = 0
  releaseItem(w, u, action)
}

/**
 * FUN_0042dc90: the object it carries, put down `action.angle` degrees from its facing
 * (FUN_00559ed0 with its last argument 1: obstacles and characters count). The commando says
 * NM, plays its BICHOSOLTAR (LANZABARCA) forwards and goes to state 7, to turn to it; the angle
 * becomes the turn left (above 180, less 360). Its walk stops. Returns whether it fitted.
 */
function releaseItem(w: Sim, u: Unit, action: VerbAction): boolean {
  const o = itemsOf(w, u).find((d) => d.holder === u.id)
  if (!o || placeAhead(w, u, o, action.angle) === null) return false
  const kit = u.kit!
  kit.carried = kit.carried.filter((c) => c.token !== o.id)
  endOrder(u)
  say(w, u, 'NM')
  requestPose(u, u.items!.release, 1)
  action.state = 7
  action.ticks = 0
  action.object = o.id
  if (action.angle > 180) action.angle -= 360
  return true
}

/**
 * One tick of ClassAUManejaItem (method 3, FUN_0042e120), by its state (`+0x24`):
 * - 6: it looks for another place (`+0x94` counts the tries): `+0x98` = facing + 11.25° · k,
 *   then facing − 11.25° · k, for k = 1… (the code adds the facing, and FUN_00559ed0 adds it
 *   again: the angles tried are not the ones around the commando). After 16 tries it says IM
 *   and is over.
 * - 7: the commando turns by what is left of `+0x98`, 45° a tick at most (FUN_00616ef0, the
 *   facing itself), until less than 1° is left; then 3.
 * - 3: once its BICHOSOLTAR has played (`+0x94` up to `bicho+0x3d0`), the object shows
 *   (FUN_00559340(1)) and the verb hides (FUN_0055ef40); over (FUN_0042d880).
 * - 4: it asks the object to be picked up (MSGA_OBJETO_RECOGER) and stops (MSGO_MOTOR_PARAR),
 *   every tick until it says yes: the raft folds first. Then BICHOSOLTAR backwards, the object
 *   into its container (FUN_00559d60), and 5 (FUN_0042dd90).
 * - 5: once BICHOSOLTAR has played, the verb shows (FUN_0055ef20) and it says NM; over
 *   (FUN_0042d900).
 *
 * Over, it is idle again (state 1, method 11) and lets the animation go. Returns whether it is
 * over.
 */
function stepItem(w: Sim, u: Unit, action: VerbAction): boolean {
  const kit = u.kit!
  const verb = u.items!.verb
  const o = action.object ? w.object(action.object) : undefined
  switch (action.state) {
    case 6: {
      let plus = u.angle
      let minus = u.angle
      for (;;) {
        if (action.ticks++ === 16) {
          say(w, u, 'IM')
          return endItem(u, action)
        }
        plus += 11.25
        minus -= 11.25
        action.angle = plus
        if (releaseItem(w, u, action)) return false
        action.angle = minus
        if (releaseItem(w, u, action)) return false
      }
    }
    case 7: {
      if (Math.abs(action.angle) < 1) {
        action.state = 3
        return false
      }
      const step = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, action.angle))
      u.angle = (((u.angle + step) % 360) + 360) % 360
      u.heading = u.angle
      action.angle -= step
      return false
    }
    case 3:
      if (++action.ticks < releaseTicks(u)) return false
      if (o) o.shown = true
      setAvailable(kit, verb, false)
      return endItem(u, action)
    case 4:
      if (!o || o.holder !== null) return endItem(u, action)
      endOrder(u)
      if (!askToPickUp(o)) return false
      requestPose(u, u.items!.release, -1)
      enterContainer(o, u.id)
      kit.carried.push({ token: o.id, macro: o.macro })
      action.object = null
      action.state = 5
      action.ticks = 0
      return false
    case 5:
      if (++action.ticks < releaseTicks(u)) return false
      setAvailable(kit, verb, true)
      say(w, u, 'NM')
      return endItem(u, action)
  }
  return endItem(u, action)
}

/** ClassAUManejaItem back to idle (state 1): its animation request goes. Over. */
function endItem(u: Unit, action: VerbAction): boolean {
  u.pose = null
  action.state = 1
  endVerbAction(action)
  return true
}

/** ClassAUManejaItem refuses to be cancelled (its method 10, FUN_0042d860, answers 0). */
export const ITEM: VerbMechanic = { start: startItem, step: stepItem, cancellable: () => false }
