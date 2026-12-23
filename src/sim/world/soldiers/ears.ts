// The ears, and the noises that depend on how something is (docs/motor/ruidos-eventos.md): once a
// tick, after everyone has acted and before the noises age, each listener is left with what it
// hears, which its brain takes in the next one (soldiers.ts). The nests' gunners (SOL-09) and the
// patrols (SOL-04) do not react yet.
//
// OURS: one pass for all of them. In the game each ear listens at the end of its character's own
// turn (FUN_0055c0a0), so a noise made once reaches twice the ones whose turn comes after it and
// once the others; here it reaches every listener twice, in its tick and in the next one.

import { hear } from '../../hearing'
import { heardNoises } from '../../noise'
import type { Sim } from '../internals'
import { holdDecoys } from '../verbs/decoy'
import { holdBurstNoises } from '../verbs/guns'
import { holdNestNoises } from './nests'
import { holdTurretNoises } from './patrolBoat'

export function stepEars(w: Sim): void {
  holdBurstNoises(w)
  holdNestNoises(w)
  holdTurretNoises(w)
  holdDecoys(w)
  const noises = heardNoises(w)
  for (const u of w.units) {
    if (u.heard === null) continue
    // As with its eyes (`looks`): the dead, the carried and the gone hear nothing.
    u.heard = u.death || u.gone || u.holder !== null ? [] : hear(u, noises)
  }
}
