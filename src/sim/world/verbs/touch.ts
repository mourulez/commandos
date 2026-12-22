// MSG_ACTUASOBRE: a commando touches an element, and it answers by what it is.

import { ladderTouch } from '../../ladder'
import { unrollLadder, type WorldObject } from '../../objects'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { startBarrel } from './barrel'
import { startLadderClimb } from './ladders'
import { takeTrap } from './trap'

/**
 * MSG_ACTUASOBRE: a commando touches the element (the hand, auUsar), and the element answers.
 * The barrel (FUN_004e3ed0) sends MSG_SOY_UN_BARRIL back, and the commando (FUN_00560bf0) turns
 * it into its AuCogeBarril, if it has one: `startBarrel`. The trap (FUN_004f35d0) sends
 * MSG_SOY_UN_CEPO back, always, and the commando's AuManejaCepo picks it up (`takeTrap`). The
 * others are not modelled.
 */
export function actOn(w: Sim, u: Unit, o: WorldObject): void {
  if (o.kind === 'barrel') startBarrel(u, o)
  else if (o.kind === 'trap') takeTrap(w, u, o)
  else if (o.ladder) {
    const touch = ladderTouch(o.state, o.ladder.wall, o.ladder.params, u.z)
    if (touch === 'unroll') unrollLadder(o)
    else if (touch === 'climb') startLadderClimb(w, u, o)
  }
}
