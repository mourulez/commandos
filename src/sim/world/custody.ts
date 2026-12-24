// A commando detained by a patrol: what MSGA_DETENIDO_SETMODE does to him (his bicho,
// FUN_00560bf0, and his AcDetenido, FUN_004fc850), how he goes behind the corporal, and how the
// player's orders free him. Who detains him is squadBrain.ts's. See docs/motor/detencion.md.

import { CHARISMA, type MotorClaim } from '../arbiter'
import { CUSTODY, CUSTODY_STEP, follows } from '../custody'
import { slotOf } from '../verbs'
import {
  freshWalk,
  type Place,
  takeNews,
  tickWalk,
  walkFollow,
  type WalkHost,
  walkPause,
  walkResume,
  walkStop,
} from '../walkOrder'
import { claimOf } from './actions'
import type { Sim } from './internals'
import type { Command } from './orders'
import { standUp } from './poses'
import { custodyEnded } from './soldiers/patrols'
import { walkHost } from './soldiers/walkHost'
import type { Unit } from './unit'
import { askPosture, interrupt, takesPoint } from './verbs/running'
import { endOrder } from './walking/motor'

/** The speed of a detained commando's AcpAndar: nobody gives it another one (FUN_004fcb40). */
const FOLLOW_SPEED = 2.5

/** His AcDetenido's claim on the motor (OURS: its AcpAndar's is 5 more, with nobody in between). */
const custodyClaim = (u: Unit): MotorClaim =>
  claimOf(u, 'AcDetenido', u.kit?.charisma.ACDETENIDO ?? CHARISMA.detained)

/** His motor is his AcDetenido's to order about. */
const drives = (u: Unit) => u.arbiter?.owner === custodyClaim(u)

/**
 * What his AcpAndar asks of the world: as the patrols', but its messages to the motor are lost while
 * a higher action has it (a verb that did not let itself be cancelled).
 */
function custodyHost(w: Sim, u: Unit): WalkHost {
  const host = walkHost(w)
  return drives(u) ? host : { ...host, stop: () => {}, goTo: () => {}, pace: () => {} }
}

/**
 * MSGA_DETENIDO_SETMODE {mode, owner}. Detained, and not held yet, what he is doing is cancelled
 * and he stands up at once; if it does not let itself (`interrupt`), he is detained without being
 * held: he goes behind the corporal once it is over, and the player's orders do not free him. Out of
 * it, the corporal who had him is told in this moment (MSGA_REPORT_ENDDETENIDO), and he stops.
 */
export function setCustody(w: Sim, u: Unit, mode: number, owner: string | null): void {
  const c = u.custody
  if (u.death) {
    c.mode = mode
    c.owner = owner
    return
  }
  if (mode === CUSTODY.detained && !c.held && !u.house && !u.aboard) {
    if (interrupt(w, u)) {
      standUp(u)
      c.held = true
    } else setMode(w, u, CUSTODY.normal, null)
  }
  setMode(w, u, mode, owner)
  askPosture(u)
}

/** FUN_004fc850. */
function setMode(w: Sim, u: Unit, mode: number, owner: string | null): void {
  const c = u.custody
  const before = { mode: c.mode, owner: c.owner }
  c.mode = mode
  c.owner = owner
  if (mode === CUSTODY.detained) {
    if (c.walk) walkResume(c.walk)
    if (c.walk && c.step !== CUSTODY_STEP.still) walkStop(c.walk, u, custodyHost(w, u))
    c.step = CUSTODY_STEP.still
    return
  }
  if (before.mode !== CUSTODY.detained) return
  if (before.owner !== null) custodyEnded(w, before.owner, u.id)
  const drove = drives(u)
  if (c.walk) walkPause(c.walk, u, custodyHost(w, u))
  if (drove) endOrder(u)
  u.arbiter?.release(custodyClaim(u))
}

/**
 * MSGA_ORDEN_MUEVETE (FUN_004fcb40): behind whoever has him, in `place`, always at FOLLOW_SPEED.
 * Told again, he keeps the place he goes to: AcpAndar has its own copy of the order (FUN_0053fa50).
 */
export function followIn(w: Sim, u: Unit, place: Place): void {
  const c = u.custody
  const ref = w.unit(place.ref)
  if (!ref || u.death || c.mode !== CUSTODY.detained || c.step === CUSTODY_STEP.following) return
  u.arbiter?.claim(custodyClaim(u))
  c.walk ??= freshWalk()
  c.step = CUSTODY_STEP.following
  walkFollow(
    c.walk,
    u,
    { ...place, angle: ref.angle, file: false },
    FOLLOW_SPEED,
    custodyHost(w, u),
  )
  freeIfLost(w, u)
}

/** FUN_004fc050: his AcpAndar's tick, while he is detained. */
export function stepCustody(w: Sim, u: Unit): void {
  const { walk } = u.custody
  if (!walk || u.death || !follows(u.custody)) return
  // OURS: with the motor a higher action's, his AcpAndar waits too.
  if (!u.arbiter?.claim(custodyClaim(u))) return
  tickWalk(walk, u, custodyHost(w, u))
  freeIfLost(w, u)
}

/** MSGA_ANDAR_BADFOLLOW: with no way to his place nor to the corporal, he gets free (FUN_004fc090). */
function freeIfLost(w: Sim, u: Unit): void {
  if (takeNews(u.custody.walk!) === 'lost') setCustody(w, u, CUSTODY.normal, null)
}

/**
 * An order of the player's, before it is carried out: if he is held, one on the map frees him, and
 * then it goes on (FUN_005dcdc0, which FUN_005e0570 calls with every tap, and FUN_00560bf0). Not one
 * the interface does not pass on (`takesPoint`), nor the tap on a wall that sets him climbing
 * (FUN_005dffe0), nor a verb of the stack that needs no target (FUN_005de2b0).
 */
export function freeByOrder(w: Sim, command: Command): void {
  const u = w.unit(command.unit)
  if (!u?.custody.held || u.death || !onMap(u, command)) return
  setCustody(w, u, CUSTODY.normal, null)
  u.custody.held = false
  askPosture(u)
}

function onMap(u: Unit, command: Command): boolean {
  switch (command.type) {
    case 'moveTo':
      return takesPoint(u)
    case 'use':
    case 'climbTurn':
      return true
    case 'verb':
      return !!command.target && !!u.kit && slotOf(u.kit, command.verb) !== undefined
    default:
      return false
  }
}
