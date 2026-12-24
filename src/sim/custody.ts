// Whose hands a character is in: the mode every bicho has (`*(bicho+0x180)`), which the patrols and
// the loose soldiers set and all the Germans look at, and what a commando's AcDetenido keeps. The
// world carries it out (world/custody.ts). See docs/motor/detencion.md.

import { walkFailed, type WalkMemory } from './walkOrder'
import type { MotorFailure } from './world/walking/motor'

/** The modes (the names of FUN_004fc1a0). */
export const CUSTODY = {
  normal: 0,
  /** Vigilado. Nobody sets it in what has been read; the Germans treat it as detained. */
  watched: 1,
  /** Detenido: he goes behind the corporal who has him. */
  detained: 2,
  /** Hostil: somebody is attacking him; no patrol arrests him. */
  hostile: 3,
  /** Pasivo and No Hostil: nobody sets them in what has been read. */
  passive: 4,
  notHostile: 5,
} as const

/** What AcDetenido does with him while he is detained (`+0x28`). */
export const CUSTODY_STEP = { still: 0, following: 1 } as const

export interface Custody {
  /** One of CUSTODY. */
  mode: number
  /** Who has set it: the corporal, or the soldier who has marked him. Null: nobody. */
  owner: string | null
  /**
   * `bicho+0x338 & 2`: he was made to leave what he was doing. The interface goes by this, and not
   * by the mode: the player's next order on the map frees him, his stack has no posture, and he is
   * in no group. Going back to normal does not clear it.
   */
  held: boolean
  /** One of CUSTODY_STEP. */
  step: number
  /** Its own AcpAndar's; null until he is first told to follow. */
  walk: WalkMemory | null
}

export const freshCustody = (): Custody => ({
  mode: CUSTODY.normal,
  owner: null,
  held: false,
  step: CUSTODY_STEP.still,
  walk: null,
})

/**
 * Whether the soldiers, the nest's gunner and the trail take no notice of him: watched or detained
 * (FUN_005101e0, FUN_004fbc80).
 */
export const inCustody = (c: Custody): boolean =>
  c.mode === CUSTODY.watched || c.mode === CUSTODY.detained

/** Whether a loose soldier may go for him (FUN_004dad00): not watched, detained nor out of the fight. */
export const isPrey = (mode: number): boolean =>
  mode === CUSTODY.normal || mode === CUSTODY.hostile || mode === CUSTODY.passive

/** He goes behind the corporal who has him. */
export const follows = (c: Custody): boolean =>
  c.mode === CUSTODY.detained && c.step === CUSTODY_STEP.following

/** The motor has failed (`motorFailed`): his AcpAndar's business, while he follows. */
export function custodyFailed(c: Custody, failure: MotorFailure): void {
  if (c.walk && follows(c)) walkFailed(c.walk, failure)
}
