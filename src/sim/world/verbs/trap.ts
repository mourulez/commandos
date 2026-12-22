// The trap (AuManejaCepo): putting it down and picking it up. It springs in walking/contacts.ts.

import { enterContainer, inReach, lying, namedLike, type WorldObject } from '../../objects'
import { endVerbAction, startVerbAction, type VerbAction } from '../../verbAction'
import { type Kit, setAllowed } from '../../verbs'
import { becomeAction, say } from '../actions'
import { angleTo } from '../angles'
import type { Sim } from '../internals'
import { placeTicks, putAhead } from '../placing'
import { requestPose, SEQ } from '../poses'
import type { Unit, UnitInit } from '../unit'
import { endOrder } from '../walking/motor'
import type { VerbMechanic } from './mechanic'

/** What ClassAUManejaCepo reads from the MIS. */
export interface TrapHandler {
  /** `.TOKENCEPO` (`+0x30`): the start of its trap's name (CEPO). */
  readonly token: string
}

/** Its AuManejaCepo, with the start of its trap's name. */
export function bindTrap(u: Unit, init: UnitInit): void {
  const trap = init.kit?.trap
  if (u.kit?.charisma.AUMANEJACEPO !== undefined && trap) u.trap = { token: trap }
}

/** The objects named like its AuManejaCepo's `.TOKENCEPO`. */
function trapsOf(w: Sim, u: Unit): WorldObject[] {
  const trap = u.trap
  return trap ? w.objects.filter((o) => namedLike(o, trap.token)) : []
}

/**
 * AuManejaCepo's method 17 (FUN_004305e0): CEPO while its container holds an object named like
 * its `.TOKENCEPO`.
 */
export function askTrap(w: Sim, u: Unit, kit: Kit): void {
  if (u.trap)
    setAllowed(
      kit,
      'CEPO',
      trapsOf(w, u).some((o) => o.holder === u.id),
    )
}

/** AuManejaCepo's start (method 12, FUN_0042ff50) with CEPO's subcommand, SUELTA: state 2. */
function startTrap(_w: Sim, u: Unit, action: VerbAction): void {
  if (!u.trap) {
    endVerbAction(action)
    return
  }
  action.state = 2
}

/**
 * MSG_SOY_UN_CEPO reaches the commando (the trap's answer to the hand): AuManejaCepo's method 4
 * (FUN_004306e0) says NM and picks it up (FUN_00430200), as the commando's action. With a trap
 * already under way (`+0x54`) or out of reach (FUN_0055aca0), nothing (state 0). Otherwise it
 * turns to it (MSGO_MOTOR_SETANG), plays PONEBOMBA backwards (priority 10), counter 0, state 3.
 */
export function takeTrap(w: Sim, u: Unit, o: WorldObject): void {
  if (!u.trap) return
  say(w, u, 'NM')
  const busy = u.verb?.verb === 'CEPO' && u.verb.phase !== 'end' && u.verb.object !== null
  if (busy || !lying(o) || !inReach(u, o)) return
  const action = startVerbAction('CEPO', null, w.tick)
  endOrder(u)
  u.turnTo = angleTo(u, o.x, o.y)
  requestPose(u, SEQ.placeBomb, -1)
  action.object = o.id
  action.ticks = 0
  action.state = 3
  becomeAction(u, action)
}

/**
 * One tick of AuManejaCepo (method 3, FUN_00430830), by its state (`+0x28`):
 * - 2: the trap in its container (FUN_00557c40, by the start of its name), put down ahead
 *   (`putAhead`): it says NM; 5, counter 4. With none, or nowhere to put it, it cancels itself
 *   (method 13) and says nothing.
 * - 5: once the commando faces it (within 5° of `+0x50`), or once the counter is down to 0 (4
 *   ticks at most), PONEBOMBA forwards (priority 6), counter 0; then 6.
 * - 6: once PONEBOMBA has played, the trap shows (FUN_00559340(1)). Over.
 * - 3: the trap goes into its container (FUN_00559d60); then 4.
 * - 4: once PONEBOMBA has played, over.
 *
 * Returns whether it is over.
 */
function stepTrap(w: Sim, u: Unit, action: VerbAction): boolean {
  const kit = u.kit!
  const o = action.object ? w.object(action.object) : undefined
  switch (action.state) {
    case 2: {
      const carried = trapsOf(w, u).find((t) => t.holder === u.id)
      const angle = carried ? putAhead(w, u, carried) : null
      if (!carried || angle === null) break
      say(w, u, 'NM')
      action.object = carried.id
      action.angle = angle
      action.ticks = 4
      action.state = 5
      return false
    }
    case 5:
      if (Math.abs(u.angle - action.angle) < 5 || --action.ticks <= 0) {
        requestPose(u, SEQ.placeBomb, 1)
        action.ticks = 0
        action.state = 6
      }
      return false
    case 6:
      if (++action.ticks < placeTicks(u)) return false
      if (o) {
        o.shown = true
        kit.carried = kit.carried.filter((c) => c.token !== o.id)
      }
      break
    case 3:
      if (o && o.holder === null) {
        enterContainer(o, u.id)
        kit.carried.push({ token: o.id, macro: o.macro })
      }
      action.state = 4
      return false
    case 4:
      if (++action.ticks < placeTicks(u)) return false
      break
  }
  resetTrap(u, action)
  endVerbAction(action)
  return true
}

/** AuManejaCepo's method 13 (FUN_0042ff80): the animation goes, no trap under way, state 0. */
function resetTrap(u: Unit, action: VerbAction): void {
  u.pose = null
  action.object = null
  action.state = 0
}

/**
 * AuManejaCepo lets itself be cancelled (its method 10, FUN_0042ffb0) but in its state 5: the trap
 * put down, the commando turning to it.
 */
export const TRAP: VerbMechanic = {
  start: startTrap,
  step: stepTrap,
  cancellable: (action) => action.state !== 5,
  cancel: (_w, u, action) => resetTrap(u, action),
}
