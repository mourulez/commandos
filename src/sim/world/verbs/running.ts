// The commandos' verbs: starting one, its tick, cancelling it and giving way to another action.

import {
  endVerbAction,
  isDecoyVerb,
  startVerbAction,
  stepVerbAction,
  type VerbAction,
  type VerbTarget,
} from '../../verbAction'
import { setPosture, verbDef, type VerbId, verbShown } from '../../verbs'
import { gotoClaim, say, verbClaim } from '../actions'
import type { Sim } from '../internals'
import { setCrouched } from '../poses'
import type { Unit } from '../unit'
import { isExitVerb, startExit, stepExit } from '../vehicles/exits'
import { endOrder } from '../walking/motor'
import { walkOrder } from '../walking/route'
import { BARREL, putDownBarrel, stepBarrel } from './barrel'
import { askBombs, startBomb, stepBomb } from './bomb'
import { startCamouflage, stepCamouflage } from './camouflage'
import { endClimb, stepClimbing } from './climbing'
import { DECOY_SUBCOMMAND, startDecoy, stepDecoy } from './decoy'
import { askDive, startDive, stepDive, surface } from './dive'
import { GRAPPLE, putDownBody, stepGrapple } from './grapple'
import { aimGun, isGunVerb, putGunAway, startGun, stepGun } from './guns'
import { startHand, stepHand } from './hand'
import { startItem, stepItem } from './item'
import { endKnife, startKnife, stepKnife } from './knife'
import { lyingBody } from './reach'
import { askTrap, resetTrap, startTrap, stepTrap } from './trap'
import { stepUse, useClaim } from './use'

/**
 * A commando's verb, as the interface runs it: only one the stack shows (`verbShown`: while an
 * exclusive verb runs, only that one), then its action asks for the motor with its `.CARISMA`
 * and starts (FUN_005de2b0), and it is the running verb (`Kit.running`) until it ends. The
 * running verb touched again is cancelled (the game's methods 10 and 13): the commando gets up
 * from its hiding place or out of the water.
 *
 * The posture gets down or up; camouflage and the diving suit run their own state, and stop a
 * walk, as a new action of the game cancels the walking one; the decoy's verbs drop it or
 * switch it (AuManejaSegnuelo); the hand on a decoy goes and picks it up (ClassAUCoger); any
 * other verb is a stub, which ends in this same tick (`settle`). Another verb while one runs
 * cancels that one first (FUN_005de2b0, state 5). ASSUMPTION: an order that cannot have the motor
 * (a higher action has it) is dropped, not kept for later.
 */
export function startVerb(w: Sim, u: Unit, verb: VerbId, target: VerbTarget | null): void {
  const { kit, arbiter } = u
  if (!kit || !arbiter || !verbShown(kit, verb)) return
  // An action the hand started, outside the interface, that cannot be cancelled: the new verb
  // is dropped, as when it runs from the interface.
  if (u.verb && u.verb.phase !== 'end' && !cancellable(u, u.verb)) return
  if (kit.running !== null && u.verb && u.verb.phase !== 'end') {
    // The weapon out: a tap on the map is its target (its method 4 takes MSGA_ACTUASOBRE*).
    if (kit.running === verb && isGunVerb(verb) && target) {
      aimGun(w, u, u.verb, target)
      return
    }
    // The running verb touched again is undone; a verb with a target is aimed anew (OURS: on a
    // touch screen it is armed first, so the touch is not on the stack).
    const again = kit.running === verb && verbDef(verb).use !== 'target'
    if (!cancelVerb(w, u) || again) return
  }
  // The verb's action takes the commando's place (FUN_00560100): the barrel carried is put
  // down first, and if it cannot be, the verb is dropped (OURS, decided: the game starts it
  // anyway and leaves the barrel in the container); auUsar on its way stops.
  if (!takeOver(w, u)) return
  const claim = verbClaim(u, verb)
  if (!arbiter.claim(claim)) {
    arbiter.release(claim)
    return
  }
  // The hand does something on an object, or on a body.
  const body = verb === 'MANO' && !target?.object && lyingBody(w, target?.unit ?? null, u)
  const action = startVerbAction(verb, target, w.tick, !!body)
  u.verb = action
  if (verbDef(verb).slotGroup === 'posture') setCrouched(u, verb === 'AGACHARSE')
  else if (verb === 'CAMUFLARSE') startCamouflage(w, u, action)
  else if (verb === 'TRAJEBUZO' && u.aboard) startExit(w, u, u.aboard)
  else if (verb === 'TRAJEBUZO') startDive(w, u, action)
  else if (isExitVerb(verb) && u.aboard) startExit(w, u, u.aboard)
  else if (verb === 'SEGNUELO' || verb === 'ACTSENUELOOFF' || verb === 'ACTSENUELOON')
    startDecoy(w, u, action, DECOY_SUBCOMMAND[verb])
  else if (verb === 'MANO' && !action.stub) startHand(w, u, action)
  else if (verb === u.items?.verb) startItem(w, u, action)
  else if (verb === 'BOMBATIEMPO') startBomb(w, u, action)
  else if (verb === 'CEPO') startTrap(u, action)
  else if (verb === 'CUCHILLO') startKnife(w, u, action)
  else if (isGunVerb(verb)) startGun(w, u, action, target)
  if (action.phase === 'end') arbiter.release(claim)
  else kit.running = verb
  // The knife on no soldier: the tap is a point to walk to (OURS).
  if (verb === 'CUCHILLO' && action.phase === 'end' && target) walkOrder(w, u, target.x, target.y)
}

/**
 * After the unit's tick: the posture's slot follows the posture once the transition is over
 * (AGACHARSE ↔ LEVANTARSE); the walking order lets go of the motor when it ends; the verb under
 * way takes its step and, once over, lets go too.
 */
export function settle(w: Sim, u: Unit): void {
  if (u.kit && !u.transition) setPosture(u.kit, u.crouched)
  if (!u.arbiter) return
  if (u.path.length === 0) u.arbiter.release(gotoClaim(u))
  // The actions started by another one this tick (the hand's or auUsar's MSG_ACTUASOBRE) take
  // their first step on the next: AuCogeBarril and AuGarfio first, then auUsar, then the verb.
  if (u.barrel && u.barrel.state !== BARREL.idle) stepBarrel(w, u, u.barrel)
  if (u.grapple && u.grapple.state !== GRAPPLE.idle) stepGrapple(w, u, u.grapple)
  if (u.use && stepUse(w, u, u.use)) {
    u.use = null
    u.arbiter.release(useClaim(u))
  }
  if (u.climb && u.climb.state !== 0) stepClimbing(w, u, u.climb)
  const action = u.verb
  if (action && action.phase !== 'end') {
    let over = false
    if (action.verb === 'CAMUFLARSE') over = stepCamouflage(w, u, action)
    else if (isDecoyVerb(action.verb)) over = stepDecoy(w, u, action)
    else if (action.verb === 'MANO' && !action.stub) over = stepHand(w, u, action)
    else if (action.verb === u.items?.verb) over = stepItem(w, u, action)
    else if (action.verb === 'BOMBATIEMPO') over = stepBomb(w, u, action)
    else if (action.verb === 'CEPO') over = stepTrap(w, u, action)
    else if (action.verb === 'CUCHILLO') over = stepKnife(w, u, action)
    else if (isGunVerb(action.verb)) over = stepGun(w, u, action)
    else if (isExitVerb(action.verb) || (action.verb === 'TRAJEBUZO' && u.aboard))
      over = stepExit(w, u, action)
    else if (action.verb === 'TRAJEBUZO') over = stepDive(w, u, action)
    else over = stepVerbAction(action, u.transition !== null)
    if (over) u.arbiter.release(verbClaim(u, action.verb))
  }
  // The interface's tick (FUN_005e14b0): the running verb's action is over, so is its turn.
  if (u.kit && (!u.verb || u.verb.phase === 'end')) u.kit.running = null
  askActions(w, u)
}

/**
 * The interface asks each live verb's action whether it can run now (method 17, FUN_005def30):
 * the diving suit's, AuManejaBomba's and AuManejaCepo's. The others' are not modelled and stay
 * allowed.
 */
export function askActions(w: Sim, u: Unit): void {
  if (!u.kit) return
  askDive(w, u, u.kit)
  askBombs(w, u, u.kit)
  askTrap(w, u, u.kit)
}

/**
 * The running verb's action is cancelled (methods 10 and 13). Camouflage stops, and the commando
 * is back on its feet at once; diving ends; AuManejaSegnuelo only goes back to its state 0
 * (method 13, FUN_00430a90: a decoy placed and not shown yet stays so); the hand stops walking;
 * the knife stops and puts its animation away (FUN_0041f080), before it strikes with no blow.
 * ClassAUManejaItem refuses (its method 10, FUN_0042d860, answers 0): returns false. The posture
 * and the stubs are left alone.
 */
export function cancelVerb(w: Sim, u: Unit): boolean {
  const action = u.verb
  if (!action || action.phase === 'end') return true
  if (!cancellable(u, action)) return false
  if (action.verb === 'CAMUFLARSE') {
    // Method 10 (FUN_00423090) says NM; method 13 (FUN_00423010) says it again if it was
    // hidden, but only one line sounds at a time.
    say(w, u, 'NM')
    u.camouflaged = false
    u.unlisted = false
    u.pose = null
    action.state = 0
  } else if (isExitVerb(action.verb) || (action.verb === 'TRAJEBUZO' && u.aboard)) {
    // Getting out, given up: it stays in (the vehicle stays stopped).
  } else if (action.verb === 'TRAJEBUZO') surface(w, u)
  else if (isDecoyVerb(action.verb)) action.state = 0
  else if (action.verb === 'MANO' && !action.stub) endOrder(u)
  else if (action.verb === 'CEPO') resetTrap(u, action)
  else if (action.verb === 'CUCHILLO') {
    endOrder(u)
    endKnife(u, action)
  } else if (isGunVerb(action.verb)) putGunAway(w, u, action)
  else return true
  endVerbAction(action)
  u.arbiter?.release(verbClaim(u, action.verb))
  return true
}

/**
 * Method 10 of the action under way: whether it lets itself be cancelled. ClassAUManejaItem's
 * (FUN_0042d860) and AuManejaBomba's (FUN_0042e660) answer 0, never; AuManejaCepo's
 * (FUN_0042ffb0), not in its state 5 (the trap put down, the commando turning to it). The
 * others do.
 */
export function cancellable(u: Unit, action: VerbAction): boolean {
  if (action.verb === u.items?.verb || action.verb === 'BOMBATIEMPO') return false
  return !(action.verb === 'CEPO' && action.state === 5)
}

/**
 * A new action takes the commando's place (FUN_00560100, FUN_005de4d0: the current one gets
 * methods 10 and 13). auUsar on its way stops; AuCogeBarril puts the barrel down
 * (`putDownBarrel`), AuGarfio the body (`putDownBody`). Returns false if what it carries could
 * not be put down: the commando says IM, keeps it, and the new action does not start (OURS,
 * decided: the game starts it anyway and leaves it in the container, with no action to carry
 * it; AuGarfio's method 13 does nothing more and keeps it).
 */
export function takeOver(w: Sim, u: Unit): boolean {
  // AuEscalar's method 10 (FUN_00428210) refuses while it climbs (state 4); before, method 13
  // calls it off.
  if (u.climb && u.climb.state === 4) return false
  if (u.climb && u.climb.state !== 0) endClimb(w, u, u.climb, null)
  if (u.use) {
    endOrder(u)
    u.use = null
    u.arbiter?.release(useClaim(u))
  }
  return putDownBarrel(w, u) && putDownBody(w, u)
}
