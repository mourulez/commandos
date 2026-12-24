// The patrols (docs/motor/patrullas-reaccion.md): what squadBrain.ts asks of the World, and what the
// World tells a patrol of its members.

import { CUSTODY } from '../../custody'
import { findPath } from '../../nav/path'
import { addVoice } from '../../noise'
import type { SightTarget } from '../../sight'
import {
  custodyEnded as prisonerFree,
  soldierDied,
  soldierHurt,
  type SquadHost,
  stepSquad,
  succeed,
} from '../../squadBrain'
import { meshOf } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { walkHost } from './walkHost'

/** The patrols act on what their members have seen (`stepSquad`). */
export function stepSquads(w: Sim, byId: ReadonlyMap<string, SightTarget>): void {
  const host = squadHost(w, byId)
  for (const squad of squadsOf(w)) stepSquad(squad, host)
}

/** The patrols, in the order of their corporals now. */
const squadsOf = (w: Sim) =>
  w.units.flatMap((u) => (u.behaviour?.squad?.corporal === u.id ? [u.behaviour.squad] : []))

/** An impact on a patrol's member (`impact`): its corporal is told. */
export function memberHurt(w: Sim, u: Unit): void {
  if (u.behaviour?.squad) soldierHurt(u.behaviour.squad, u.id, squadHost(w))
}

/** MSGA_ARGG to a patrol's member (`die`). */
export function memberDies(w: Sim, u: Unit): void {
  const squad = u.behaviour?.squad
  // The corporal's AcVigilar waits for his successor, at the end of the tick.
  if (squad?.corporal !== u.id) u.watch = null
  if (squad) soldierDied(squad, u.id, squadHost(w))
}

/** MSGA_REPORT_ENDDETENIDO to the corporal who had the commando (`setCustody`). */
export function custodyEnded(w: Sim, corporal: string, id: string): void {
  const squad = w.unit(corporal)?.behaviour?.squad
  if (squad?.corporal === corporal) prisonerFree(squad, id, squadHost(w))
}

/** The end of the tick (FUN_0059b110): the corporals who have died in it are replaced. */
export function replaceCorporals(w: Sim): void {
  for (const squad of squadsOf(w)) succeed(squad, squadHost(w))
}

/** The custody of who is not on the map. */
const NOBODYS = { mode: CUSTODY.normal, owner: null } as const

/** What the patrols ask of the world. */
function squadHost(w: Sim, byId: ReadonlyMap<string, SightTarget> = new Map()): SquadHost {
  return {
    ...walkHost(w),
    sees: (u) =>
      (u.death ? [] : (u.sight?.seen ?? [])).flatMap((id) => {
        const target = byId.get(id)
        return target ? [target] : []
      }),
    reaches: (u, [x, y]) => findPath(meshOf(w, u), [u.x, u.y], u.sector, [x, y]) !== null,
    vanish: (u) => {
      u.gone = true
      u.vision = null
      u.watch = null
      u.sight = null
    },
    custody: (id) => w.unit(id)?.custody ?? NOBODYS,
    setCustody: (id, mode, owner) => w.setCustody(id, mode, owner),
    follow: (id, place) => w.follow(id, place),
    sound: (u, effect) => shout(w, u, effect),
  }
}

/** FUN_005da680: a soldier's voice or sound, and its noise if it makes one. */
export function shout(w: Sim, u: Unit, effect: string): void {
  addVoice(w.noises, u, effect)
  w.sounds.push({ effect, volume: 0.75, at: [u.x, u.y] })
}
