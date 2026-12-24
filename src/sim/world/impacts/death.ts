// Dying (ClassAcMuerte, docs/motor/muerte.md): falling, letting go of everything, and the body.

import { CHARISMA, MotorArbiter } from '../../arbiter'
import { brainDies, letGo } from '../../brain'
import { gunnerDies } from '../../gunner'
import { DEEP_WATER } from '../../nav/navMesh'
import { USE_BODY } from '../../objects'
import { endVerbAction } from '../../verbAction'
import { claimOf } from '../actions'
import { SHALLOW_WATER } from '../ground'
import { emitEvent } from '../events'
import type { Sim } from '../internals'
import { putAt } from '../placing'
import { requestPose, SEQ, setHeight } from '../poses'
import { memberDies } from '../soldiers/patrols'
import type { Unit } from '../unit'
import { leaveCraft } from '../vehicles/exits'
import { BARREL, endBarrel, placeBarrel } from '../verbs/barrel'
import { endClimb } from '../verbs/climbing'
import { endGrapple, GRAPPLE, placeBody, putBodyAt } from '../verbs/grapple'
import { endOrder } from '../walking/motor'

/**
 * ClassAcMuerte's state (`+0x28`, the names of its MSG_GETDEBUGINFO), once the character has been
 * hit to death: `dying` (3, EMPIEZOMURIENDO: hit, it falls on its next tick), `falling` (2,
 * MURIENDO: playing MUERTE<n>), `dead` (0, MUERTO) and `body` (1, PODRIDO: a body on the ground).
 * While it lives it is SANO (6) or TOCADO (5), which the world keeps as `Unit.hurt`.
 */
export type DeathPhase = 'dying' | 'falling' | 'dead' | 'body'

export interface DeathState {
  phase: DeathPhase
  /** Ticks counted in `falling` (`+0x30`). */
  ticks: number
  /** MUERTE1 or MUERTE2, chosen when it starts to fall; '' before. */
  sequence: string
  /** Where the impact caught it (`bicho+0x184`). */
  at: readonly [number, number, number]
}

/** A pool of blood under a body (FUN_005129d0): SANGRE.ANM, CHARCOSANGRE once. */
export interface BloodPool {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly sequence: string
  /** The world's tick it appeared in: its animation plays from there. */
  readonly tick: number
}

/** SANGRE.ANM: CHARCOSANGRE, once, 3 frames in 10 ticks. */
export const BLOOD = { anim: 'SANGRE', sequence: 'CHARCOSANGRE' } as const

/**
 * ClassAcMuerte's tick (method 3, FUN_005129d0), once a tick for every character, before what
 * drives them. TOCADO, HERIDO1 plays out and it is SANO again. Hit to death, by its state:
 * - `dying` (3): it falls (`die`); `falling`.
 * - `falling` (2): once MUERTE<n> has played (`+0x88`), `dead`.
 * - `dead` (0): it tells the mission (FUN_00465300, type 1 a commando, 3 the rest); then a body
 *   (`becomeBody`).
 * - `body` (1): it stays on the last frame of MUERTE<n>.
 */
export function stepDeath(w: Sim, u: Unit): void {
  const d = u.death
  if (!d) {
    if (u.hurt > 0 && --u.hurt === 0 && u.pose?.name === SEQ.hurt) u.pose = null
    return
  }
  switch (d.phase) {
    case 'dying':
      die(w, u, d)
      break
    case 'falling':
      if (++d.ticks >= Math.trunc(Math.abs(u.sequences[d.sequence]?.duration ?? 0)))
        d.phase = 'dead'
      break
    case 'dead':
      emitEvent(w, { type: 'dead', who: u.id })
      becomeBody(w, u, d)
      break
  }
}

/**
 * ClassAcMuerte's state 3 (FUN_005129d0): `bicho+0x228 |= 0x1000` (dying or dead: the knife
 * leaves it alone), out of one of the world's lists, the motor stopped and the organs off (its
 * vision, its marks in the snow), and MUERTE<n>: MUERTE1, or with a MUERTE2 in its ANM,
 * `((last character of its name + [0x7812b8]+0x60) & 1) + 1` (OURS: the world's tick as that
 * global counter). Its actions stop: what drives it, and a commando's verb, its walk and its
 * auUsar; acMuerte takes its motor (`.CARISMA` 999). OURS: what a commando was carrying is put
 * down as when its action is cancelled, with nothing said, or left where it stands if it does
 * not fit; what it was putting down hidden is shown.
 */
function die(w: Sim, u: Unit, d: DeathState): void {
  // ClassAcUsaHabitaculo's tick, dying (`bicho+0x228 & 0x1000`, FUN_0053a240): out of the vehicle.
  if (u.aboard) leaveCraft(w, u, u.aboard, true)
  // Climbing, it lets go of the wall (OURS: it drops onto the ground under it).
  if (u.climb && u.climb.state !== 0) endClimb(w, u, u.climb, null)
  if (u.arbiter) dropAll(w, u, u.arbiter)
  endOrder(u)
  u.turnTo = null
  u.transition = null
  u.held = false
  u.hurt = 0
  u.vision = null
  u.lookout = null
  u.footprints = null
  u.sound = null
  u.ambient = null
  u.camouflaged = false
  u.unlisted = false
  u.diving = false
  u.sight = null
  u.patrolSpeed = null
  // MSGA_ARGG to its patrol (its AcVigilar too), its brain and its weapon.
  memberDies(w, u)
  if (u.brain) {
    letGo(u.brain, w)
    brainDies(u.brain, u)
  }
  if (u.gunner) gunnerDies(u.gunner)
  const last = u.name.charCodeAt(u.name.length - 1) || 0
  const n = u.sequences[`${SEQ.death}2`] ? ((last + w.tick) & 1) + 1 : 1
  setHeight(u)
  d.sequence = `${SEQ.death}${n}`
  u.pose = null
  requestPose(u, d.sequence, 1)
  d.phase = 'falling'
  d.ticks = 0
}

/** A dying commando's actions stop, and what it carries goes down (`die`). */
function dropAll(w: Sim, u: Unit, arbiter: MotorArbiter): void {
  const action = u.verb
  if (action && action.phase !== 'end') {
    const o = action.object ? w.object(action.object) : undefined
    if (o && o.holder === null && !o.shown) o.shown = true
    endVerbAction(action)
  }
  if (u.kit) u.kit.running = null
  u.use = null
  const here = { point: [u.x, u.y, u.z] as [number, number, number], sector: u.sector }
  const carry = u.barrel
  if (carry && carry.state !== BARREL.idle) {
    const o = carry.object ? w.object(carry.object) : undefined
    if (carry.state === BARREL.carrying && o && o.holder === u.id) {
      if (!placeBarrel(w, u, o, true) && !placeBarrel(w, u, o, false)) {
        putAt(o, here)
        o.shown = true
      }
    }
    endBarrel(u, carry)
  }
  const grapple = u.grapple
  if (grapple && grapple.state !== GRAPPLE.idle) {
    const body = grapple.body ? w.unit(grapple.body) : undefined
    if (
      grapple.state === GRAPPLE.carrying &&
      body &&
      body.holder === u.id &&
      !placeBody(w, u, body)
    )
      putBodyAt(body, here)
    endGrapple(u, grapple)
  }
  arbiter.claim(claimOf(u, 'acMuerte', u.deathCharisma ?? CHARISMA.death))
}

/**
 * ClassAcMuerte's state 1 (FUN_005129d0): out of more of the world's lists (nobody bumps into
 * it), its other actions stopped (MSG_DESORGANIZAR, MSG_DESACTUAR), its masks a body's
 * (`bicho+0x23c` = USE_BODY: AuGarfio takes it) and, if it is not in the water (sector types 1
 * and 3) nor in a vehicle, a pool of blood where it lies (SANGRE, CHARCOSANGRE once).
 */
function becomeBody(w: Sim, u: Unit, d: DeathState): void {
  d.phase = 'body'
  u.masks.use |= USE_BODY
  const type = w.mesh.sectors[u.sector]?.typeId
  if (type === SHALLOW_WATER || type === DEEP_WATER || u.vehicle) return
  w.bloodPools.push({
    id: `${u.id}:blood`,
    x: u.x,
    y: u.y,
    z: u.z,
    sequence: BLOOD.sequence,
    tick: w.tick,
  })
}
