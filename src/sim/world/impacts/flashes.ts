// The effects that play once: the muzzle flashes, the dust's and the flames.

import type { Sim } from '../internals'

/**
 * An effect played once where a shot leaves or ends (OURS: a list of the world's, emptied as each
 * one's sequence ends): the muzzle flash, at the shooter's place with its facing (the engine puts
 * it on the hot spot of its DISPARAPISTOLA), and the dust where it misses.
 */
export interface Flash {
  readonly id: string
  readonly anim: string
  readonly sequence: string
  readonly x: number
  readonly y: number
  readonly z: number
  /** Degrees: its direction. */
  readonly angle: number
  /** The world's tick it appeared in: its sequence plays from there. */
  readonly tick: number
  /** Ticks it plays: then it goes. */
  readonly ticks: number
  /**
   * An element of the world (a vehicle's flame, `<name>_LL`): drawn sorted with the map and the
   * characters, as a point. The shots' effects are drawn over them.
   */
  readonly element?: boolean
  /** Whose muzzle it comes out of; none for the dust. */
  readonly shooter?: string
  /** The shooter's sequence whose hot spot is the muzzle: DISPARAPISTOLA if not given. */
  readonly muzzle?: string
  /** The ANM that sequence is in: the shooter's if not given (a turret's, its own graphic's). */
  readonly muzzleAnim?: string
  /** Which of its hot spots: the first if not given. */
  readonly hotspot?: number
}

/** The shots' effects whose sequence is over go (OURS: as the game's one-shot elements end). */
export function expireFlashes(w: Sim): void {
  for (let i = w.flashes.length - 1; i >= 0; i--) {
    const f = w.flashes[i]!
    if (w.tick - f.tick >= f.ticks) w.flashes.splice(i, 1)
  }
}
