// The commandos' verbs: starting one, its tick, cancelling it and giving way to another action.

import {
  endVerbAction,
  startVerbAction,
  stepVerbAction,
  type VerbAction,
  type VerbTarget,
} from '../../verbAction'
import { setAllowed, setPosture, verbDef, type VerbId, verbShown } from '../../verbs'
import { gotoClaim, verbClaim } from '../actions'
import type { Sim } from '../internals'
import { setCrouched } from '../poses'
import type { Unit } from '../unit'
import { EXIT } from '../vehicles/exits'
import { endOrder } from '../walking/motor'
import { BARREL, putDownBarrel, stepBarrel } from './barrel'
import { askBombs, BOMB } from './bomb'
import { CAMOUFLAGE } from './camouflage'
import { endClimb, stepClimbing } from './climbing'
import { DECOY } from './decoy'
import { askDive, canDive, DIVE } from './dive'
import { GRAPPLE, putDownBody, stepGrapple } from './grapple'
import { GUN } from './guns'
import { HAND } from './hand'
import { ITEM } from './item'
import { KNIFE_VERB } from './knife'
import { MEDKIT_VERB } from './medkit'
import type { VerbMechanic } from './mechanic'
import { lyingBody } from './reach'
import { askTrap, TRAP } from './trap'
import { stepUse, useClaim } from './use'

/** A verb not modelled: it ends in its first tick. */
const STUB: VerbMechanic = {
  start: () => {},
  step: (_w, u, action) => stepVerbAction(action, u.transition !== null),
}

/** The posture gets down or up, and is over with the transition. */
const POSTURE: VerbMechanic = {
  start: (_w, u, action) => setCrouched(u, action.verb === 'AGACHARSE'),
  step: STUB.step,
}

/** What each verb does. The ones that depend on the commando are in `mechanicOf`. */
const MECHANICS: Partial<Record<VerbId, VerbMechanic>> = {
  AGACHARSE: POSTURE,
  LEVANTARSE: POSTURE,
  CAMUFLARSE: CAMOUFLAGE,
  TRAJEBUZO: DIVE,
  SEGNUELO: DECOY,
  ACTSENUELOOFF: DECOY,
  ACTSENUELOON: DECOY,
  MANO: HAND,
  BOMBATIEMPO: BOMB,
  CEPO: TRAP,
  CUCHILLO: KNIFE_VERB,
  BOTIQUIN: MEDKIT_VERB,
  PISTOLA: GUN,
  MIRILLA: GUN,
  METRALLETA: GUN,
  BARCA: EXIT,
  CAMION: EXIT,
  NIDO: EXIT,
  CASA: EXIT,
}

/** What this action of the commando does now. */
function mechanicOf(u: Unit, action: VerbAction): VerbMechanic {
  // The verb of its ClassAUManejaItem is the MIS's to say (`.ITTOK`: the raft's).
  if (action.verb === u.items?.verb) return ITEM
  if (action.verb === 'TRAJEBUZO' && u.aboard) return EXIT
  // The rifle aboard is ClassAUUsarVehiculo's shot, not ClassAUDisparar's: not modelled yet.
  if (action.verb === 'MIRILLA' && u.aboard) return STUB
  // The hand does something on an object, or on a body.
  if (action.verb === 'MANO' && action.stub) return STUB
  return MECHANICS[action.verb] ?? STUB
}

/**
 * A commando's verb, as the interface runs it: only one the stack shows (`verbShown`: while an
 * exclusive verb runs, only that one), then its action asks for the motor with its `.CARISMA`
 * and starts (FUN_005de2b0), and it is the running verb (`Kit.running`) until it ends. The
 * running verb touched again is cancelled (the game's methods 10 and 13): the commando gets up
 * from its hiding place or out of the water.
 *
 * What each one does is its mechanic's (`mechanicOf`); a verb not modelled is a stub, which ends in
 * this same tick (`settle`). Another verb while one runs cancels that one first (FUN_005de2b0,
 * state 5). ASSUMPTION: an order that cannot have the motor (a higher action has it) is dropped,
 * not kept for later.
 */
export function startVerb(w: Sim, u: Unit, verb: VerbId, target: VerbTarget | null): void {
  const { kit, arbiter } = u
  if (!kit || !arbiter || !verbShown(kit, verb)) return
  // An action the hand started, outside the interface, that cannot be cancelled: the new verb
  // is dropped, as when it runs from the interface.
  if (u.verb && u.verb.phase !== 'end' && !cancellable(u, u.verb)) return
  if (kit.running !== null && u.verb && u.verb.phase !== 'end') {
    const running = mechanicOf(u, u.verb)
    if (kit.running === verb && running.aim && target) {
      running.aim(w, u, u.verb, target)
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
  const mechanic = mechanicOf(u, action)
  mechanic.start(w, u, action)
  if (action.phase === 'end') arbiter.release(claim)
  else kit.running = verb
  if (action.phase === 'end' && target) mechanic.missed?.(w, u, target)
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
  if (action && action.phase !== 'end' && mechanicOf(u, action).step(w, u, action))
    u.arbiter.release(verbClaim(u, action.verb))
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
  askPosture(u)
}

/** Held by a patrol, he has no posture to choose (FUN_005def30). */
export function askPosture(u: Unit): void {
  if (!u.kit) return
  setAllowed(u.kit, 'AGACHARSE', !u.custody.held)
  setAllowed(u.kit, 'LEVANTARSE', !u.custody.held)
}

/**
 * The running verb's action is cancelled (methods 10 and 13) and lets go of the motor. Returns
 * false if it does not let itself (`VerbMechanic.cancellable`); one with nothing to cancel, the
 * posture and the stubs, is left alone.
 */
export function cancelVerb(w: Sim, u: Unit): boolean {
  const action = u.verb
  if (!action || action.phase === 'end') return true
  if (!cancellable(u, action)) return false
  const mechanic = mechanicOf(u, action)
  if (!mechanic.cancel) return true
  mechanic.cancel(w, u, action)
  endVerbAction(action)
  u.arbiter?.release(verbClaim(u, action.verb))
  return true
}

/** Method 10 of the action under way: whether it lets itself be cancelled. */
export function cancellable(u: Unit, action: VerbAction): boolean {
  return mechanicOf(u, action).cancellable?.(action) ?? true
}

/**
 * A new action takes the commando's place (FUN_00560100, FUN_005de4d0: the current one gets
 * methods 10 and 13). auUsar on its way stops; AuCogeBarril puts the barrel down
 * (`putDownBarrel`), AuGarfio the body (`putDownBody`). Returns false if what it carries could
 * not be put down: the commando says IM, keeps it, and the new action does not start (OURS,
 * decided: the game starts it anyway and leaves it in the container, with no action to carry
 * it; AuGarfio's method 13 does nothing more and keeps it). `kept`: what it says of the body.
 */
export function takeOver(w: Sim, u: Unit, kept: 'IM' | 'NM' = 'IM'): boolean {
  // AuEscalar's method 10 (FUN_00428210) refuses while it climbs (state 4); before, method 13
  // calls it off.
  if (u.climb && u.climb.state === 4) return false
  if (u.climb && u.climb.state !== 0) endClimb(w, u, u.climb, null)
  if (u.use) {
    endOrder(u)
    u.use = null
    u.arbiter?.release(useClaim(u))
  }
  return putDownBarrel(w, u) && putDownBody(w, u, kept)
}

/**
 * A patrol detains the commando (FUN_00560bf0): the action under way, whatever it is, is asked
 * whether it lets itself be cancelled (method 10) and is cancelled (method 13), and he stops. It
 * does not while he climbs, gets down or up, dives where he cannot come out of the water
 * (FUN_004221a0), or handles the raft or a bomb: then nothing changes and this returns false. What
 * he carries and does not fit anywhere he keeps, the body too, saying NM of it.
 */
export function interrupt(w: Sim, u: Unit): boolean {
  if (u.transition || u.climb?.state === 4) return false
  if (u.verb && u.verb.phase !== 'end' && !cancellable(u, u.verb)) return false
  if (u.diving && !canDive(w, u)) return false
  cancelVerb(w, u)
  takeOver(w, u, 'NM')
  endOrder(u)
  u.arbiter?.release(gotoClaim(u))
  return true
}

/**
 * The verbs that have nothing to do with a tap on the ground: while the interface runs one, it does
 * not pass the tap on (`+0x4c` = 0 in its table of verbs, FUN_006d36f0, which FUN_005e0570 asks).
 */
const NO_POINT: ReadonlySet<VerbId> = new Set<VerbId>([
  'BALSA',
  'BOMBATIEMPO',
  'CARTUCHO',
  'ACTIVADOR',
  'SEGNUELO',
  'ACTSENUELOON',
  'ACTSENUELOOFF',
  'CAMUFLARSE',
  'CEPO',
  'AGACHARSE',
  'LEVANTARSE',
])

/** Whether the interface gives the commando a tap on the ground now (`NO_POINT`). */
export function takesPoint(u: Unit): boolean {
  const running = u.kit?.running ?? null
  return running === null || !NO_POINT.has(running)
}
