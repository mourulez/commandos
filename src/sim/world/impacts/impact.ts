// MSGA_IMPACTO on a character (ClassAcMuerte, docs/motor/muerte.md): it is hurt, or hit to death.
// What happens to it then is in death.ts.

import { brainHit } from '../../brain'
import { gunnerHit } from '../../gunner'
import { KNIFE_SOUND, WOUND_SOUND } from '../../sound'
import { say } from '../actions'
import { emitEvent } from '../events'
import type { Sim } from '../internals'
import { requestPose, SEQ } from '../poses'
import { memberHurt } from '../soldiers/patrols'
import type { Unit } from '../unit'

/**
 * MSGA_IMPACTO (FUN_00587990): its type (1 an explosion, 7 the knife, `0xe` the trap…), its power
 * and who sent it.
 */
export interface Impact {
  type: number
  power: number
  from: string | null
}

/** The impact types ClassAcMuerte takes as a death on the spot (FUN_005135c0 → FUN_00512790). */
const INSTANT_DEATH = new Set([1, 9, 0xa, 0xd, 0xe])

/** `.BANDO ALIADO`. */
const ALLY = 2

/** The knife's impact (ClassAUAcuchillar, FUN_0041edc0): type 7, power 120. */
export const KNIFE_IMPACT = { type: 7, power: 120 } as const

/**
 * MSGA_IMPACTO on a character (ClassAcMuerte method 4, FUN_005135c0). Only while it lives (SANO
 * or TOCADO) and if it has acMuerte; a body carried is in a container and gets nothing. By the
 * impact's type:
 * - 1, 9, `0xa`, `0xd`, `0xe` (FUN_00512790): it dies on the spot, whatever the power: energy 0,
 *   `dying`, the point of the impact kept. Nothing sounds, it says nothing.
 * - any other, the knife's 7 among them (FUN_00513210): with the power at least its energy, it
 *   dies the same way; a commando says DI, and a knife's CUCH sounds at its place. Otherwise the
 *   energy goes down by the power, it plays HERIDO1 (not in a vehicle) and is TOCADO until it is
 *   over; a commando says SD, and HERI sounds for anyone else.
 *
 * Before all that, the mission is told of one on an ally (FUN_00465300, type 9), also while it is
 * dying.
 *
 * The invincible and the tutorial's (`+0x34`, `+0x2c`) are not modelled; nor type 8, the death
 * that waits 100 ticks (FUN_005126d0), which nothing sends yet and is taken as the 7.
 */
export function impact(w: Sim, u: Unit, hit: Impact): void {
  const energy = u.energy
  if (u.deathCharisma === null || !energy || u.holder !== null) return
  if (u.side === ALLY) emitEvent(w, { type: 'energy', who: u.id, lost: hit.power })
  if (u.death) return
  // AcBap's messages (FUN_004dd910): MSGA_IMPACTO alerts it.
  if (u.brain) brainHit(u.brain, u)
  if (u.gunner) gunnerHit(u.gunner)
  memberHurt(w, u)
  const instant = INSTANT_DEATH.has(hit.type)
  if (instant || hit.power >= energy.current) {
    energy.current = 0
    u.death = { phase: 'dying', ticks: 0, sequence: '', at: [u.x, u.y, u.z] }
    if (instant) return
    if (u.kit) say(w, u, 'DI')
    if (hit.type === KNIFE_IMPACT.type) w.sounds.push({ ...KNIFE_SOUND, at: [u.x, u.y] })
    return
  }
  energy.current -= hit.power
  if (!u.vehicle) {
    requestPose(u, SEQ.hurt, 1)
    u.hurt = Math.max(1, Math.trunc(Math.abs(u.sequences[SEQ.hurt]?.duration ?? 0)))
  }
  if (u.kit) say(w, u, 'SD')
  else w.sounds.push({ ...WOUND_SOUND, at: [u.x, u.y] })
}
