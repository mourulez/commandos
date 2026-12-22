// The hand (ClassAUCoger): going to an element and giving it to the action that handles it.

import {
  type Body,
  inReach,
  lying,
  namedLike,
  PICK,
  USE_BODY,
  type WorldObject,
} from '../../objects'
import { endVerbAction, startVerbAction, type VerbAction } from '../../verbAction'
import { becomeAction, say } from '../actions'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import { walkTo } from '../walking/route'
import { takeBomb } from './bomb'
import { takeDecoy } from './decoy'
import { startGrapple } from './grapple'
import { startItem } from './item'
import type { VerbMechanic } from './mechanic'
import { lyingBody, stepReach } from './reach'
import { actOn } from './touch'

/**
 * ClassAUCoger's start, on an object of the map or on a body (`+0x178`, `+0x17c`): an "ir a" to
 * it (INFERRED: to its place), and MV as any walk (FUN_0041e7d0, method 24 of the walking
 * actions). Already within reach, it turns to it on its first tick.
 */
function startHand(w: Sim, u: Unit, action: VerbAction): void {
  const target = action.target
  const o = target?.object ? w.object(target.object) : undefined
  const there: Body | null = o && lying(o) ? o : lyingBody(w, target?.unit ?? null, u)
  if (!there) {
    endVerbAction(action)
    return
  }
  if (there === o) action.object = o.id
  else action.unit = (there as Unit).id
  action.state = 2
  if (inReach(u, there)) return
  say(w, u, 'MV')
  walkTo(w, u, there.x, there.y, false)
}

/**
 * One tick of ClassAUCoger (FUN_004253e0), by its state (`+0x160`):
 * - 2: walking to the element. Gone or carried by someone, it gives up. Within reach
 *   (FUN_0055aca0), it stops and turns to it (FUN_00424cd0: MSGO_MOTOR_SETANG, the angle in
 *   `+0x170`, 3 in `+0x174`); then 5. The walk over without getting there, it gives up (OURS:
 *   the end of its "ir a", FUN_0041e4e0, has not been read).
 * - 5: facing it within 5°, or once `+0x174` has counted below 0 (4 ticks at most), it hands
 *   the element over by what it is (`handOver`). Over.
 *
 * Returns whether it is over.
 */
function stepHand(w: Sim, u: Unit, action: VerbAction): boolean {
  const step = stepReach(w, u, action)
  if (step === 'busy') return false
  endVerbAction(action)
  const o = action.object ? w.object(action.object) : undefined
  const body = lyingBody(w, action.unit)
  if (step === 'there' && o) handOver(w, u, o)
  else if (step === 'there' && body) handBody(w, u, body)
  return true
}

/**
 * FUN_00424ea0: the hand, there, says NM and gives the element to the commando's action for what
 * it is: `elemento+0x238 & comando+0x308` (`masks.pick`), then FUN_00560bf0 turns each
 * MSG_SOY_* into that action.
 * - 4, a decoy (MSG_SOY_UN_SEGNUELO): AuManejaSegnuelo, which takes it if it is one of its own
 *   and within reach (FUN_00431270);
 * - 2, the raft (MSG_SOY_LA_ZODIAK): ClassAUManejaItem, if its `.OTOK` names it, which starts as
 *   its verb does (FUN_0042e5c0): it picks it up;
 * - 1, a bomb (MSG_SOY_UNA_BOMBA, sent to the commando itself): AuManejaBomba, which picks up the
 *   first of its bombs within reach (FUN_0042ee40), not necessarily the one touched;
 * - 8 to 0x80: MSG_ACTUASOBRE to the element, which answers for itself (`actOn`): the trap, the
 *   barrel.
 *
 * The new action becomes the commando's (FUN_00560100); the hand's, the interface's running
 * verb, is over. Anything else (a commando without the action): nothing.
 */
function handOver(w: Sim, u: Unit, o: WorldObject): void {
  say(w, u, 'NM')
  const bits = o.masks.pick & u.masks.pick
  if (bits >= 0x8 && bits <= 0x80 && (bits & (bits - 1)) === 0) {
    actOn(w, u, o)
    return
  }
  let action: VerbAction | null = null
  if (bits === PICK.decoy && u.decoys?.tokens.includes(o.id)) {
    action = startVerbAction('SEGNUELO', null, w.tick)
    if (!takeDecoy(w, u, action)) return
  } else if (bits === PICK.raft && u.items && namedLike(o, u.items.object)) {
    action = startVerbAction(u.items.verb, null, w.tick)
    startItem(w, u, action)
    if (action.phase === 'end') return
  } else if (bits === PICK.bomb && u.bombs) {
    action = startVerbAction('BOMBATIEMPO', null, w.tick)
    if (!takeBomb(w, u, action)) return
  }
  if (action) becomeAction(u, action)
}

/**
 * The hand, there, on a body (FUN_004253e0): it says NM and, if the commando carries bodies
 * (`comando+0x304 & 0x20`, AuGarfio's), MSG_SOY_UN_MUERTO makes AuGarfio its action
 * (FUN_00560bf0): `startGrapple`. Otherwise nothing (searching a body is not modelled).
 */
function handBody(w: Sim, u: Unit, body: Unit): void {
  say(w, u, 'NM')
  if (u.masks.use & USE_BODY) startGrapple(u, body)
}

/** The hand, on an object or a body; cancelled, it stops walking to it. */
export const HAND: VerbMechanic = {
  start: startHand,
  step: stepHand,
  cancel: (_w, u) => endOrder(u),
}
