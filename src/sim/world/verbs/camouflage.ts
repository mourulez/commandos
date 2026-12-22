// Camouflage (ClassAUCamuflarse).

import { endVerbAction, type VerbAction } from '../../verbAction'
import { gotoClaim, say } from '../actions'
import { SNOW_OR_SAND } from '../ground'
import type { Sim } from '../internals'
import { SEQ } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import type { VerbMechanic } from './mechanic'

/**
 * ClassAUCamuflarse's start (method 12, FUN_004231d0): only on snow or sand (the sector under
 * it, `bicho+0xe4`, of type 2) and while nobody sees it (`seen`); otherwise it says IM and does
 * nothing. It says NM and goes to state 1. The walk it was on stops (the new action of the game
 * cancels the walking one).
 */
function startCamouflage(w: Sim, u: Unit, action: VerbAction): void {
  const sector = w.mesh.sectors[u.sector]
  if (sector?.typeId !== SNOW_OR_SAND || u.seen) {
    say(w, u, 'IM')
    endVerbAction(action, 'IM')
    return
  }
  say(w, u, 'NM')
  endOrder(u)
  u.arbiter?.release(gotoClaim(u))
  action.state = 1
}

/**
 * One tick of ClassAUCamuflarse (method 3, FUN_004234c0), by its state:
 * - 1: asks for the CAMUFLARSE animation at speed 1 (FUN_0055fde0), which lasts
 *   `trunc(b / speed)` ticks, 60 in COMANDO.ANM (FUN_0055a700); then 7.
 * - 7: one tick more; once they are as many as the animation's, 4. Seen meanwhile, it says IM
 *   and gives up (states 6 and 0; here in the same tick).
 * - 4: hidden: the animation stops on its frame (speed 0, `+0x3dc`), the bicho leaves two of
 *   the world's lists (FUN_006199d0, FUN_00619940) and `bicho+0x21c` = 1; then 5.
 * - 5: it stays so until another action cancels it (`cancelCamouflage`).
 *
 * Returns whether it gave up.
 */
function stepCamouflage(w: Sim, u: Unit, action: VerbAction): boolean {
  const seq = u.sequences[SEQ.camouflage]
  switch (action.state) {
    case 1:
      u.pose = seq ? { name: SEQ.camouflage, speed: 1 } : null
      action.ticks = 0
      action.state = 7
      break
    case 7:
      if (u.seen) {
        say(w, u, 'IM')
        u.pose = null
        action.state = 0
        endVerbAction(action, 'IM')
        return true
      }
      action.ticks++
      if (action.ticks >= Math.trunc(Math.abs(seq?.duration ?? 0))) action.state = 4
      break
    case 4:
      if (u.pose) u.pose.speed = 0
      u.camouflaged = true
      u.unlisted = true
      action.state = 5
      action.phase = 'hold'
      break
  }
  return false
}

/** Cancelled, the commando is back on its feet at once. */
function cancelCamouflage(w: Sim, u: Unit, action: VerbAction): void {
  // Method 10 (FUN_00423090) says NM; method 13 (FUN_00423010) says it again if it was
  // hidden, but only one line sounds at a time.
  say(w, u, 'NM')
  u.camouflaged = false
  u.unlisted = false
  u.pose = null
  action.state = 0
}

export const CAMOUFLAGE: VerbMechanic = {
  start: startCamouflage,
  step: stepCamouflage,
  cancel: cancelCamouflage,
}
