// The patrols (docs/motor/patrullas-reaccion.md): what squadBrain.ts asks of the World, and what the
// World tells a patrol of its members.

import { findPath } from '../../nav/path'
import { segmentWalkable } from '../../nav/navMesh'
import { addVoice } from '../../noise'
import type { SightTarget } from '../../sight'
import { soldierDied, soldierHurt, type SquadHost, stepSquad, succeed } from '../../squadBrain'
import { meshOf } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { walkTo } from '../walking/route'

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

/** The end of the tick (FUN_0059b110): the corporals who have died in it are replaced. */
export function replaceCorporals(w: Sim): void {
  for (const squad of squadsOf(w)) succeed(squad, squadHost(w))
}

/** AcpAndar runs (CORRE) faster than this (the float 2.8 at 0x6f0254). */
const RUN_ABOVE = 2.8
/** A route this many times as long as the straight way is too far (FUN_0053f250). */
const FAR_FACTOR = 10

/** What the patrols ask of the world. */
function squadHost(w: Sim, byId: ReadonlyMap<string, SightTarget> = new Map()): SquadHost {
  return {
    unit: (id) => w.unit(id),
    sees: (u) =>
      (u.death ? [] : (u.sight?.seen ?? [])).flatMap((id) => {
        const target = byId.get(id)
        return target ? [target] : []
      }),
    stop: (u) => w.order({ type: 'stop', unit: u.id }),
    face: (u, angle) => w.order({ type: 'face', unit: u.id, angle }),
    walk: (u, [x, y], direct, speed, again) => {
      const run = speed > RUN_ABOVE
      if (direct || segmentWalkable(meshOf(w, u), [u.x, u.y], [x, y], u.z)) {
        w.order({ type: 'moveTo', unit: u.id, x, y, run, speed, direct: true })
        return 'walking'
      }
      if (again && u.path.length === 0) return 'none'
      if (again && u.route) return 'walking'
      u.turnTo = null
      walkTo(w, u, x, y, run, speed)
      if (u.path.length === 0) return 'none'
      const straight = Math.hypot(x - u.x, y - u.y)
      return pathLength(u) > FAR_FACTOR * straight ? 'far' : 'walking'
    },
    clear: (u, [x, y]) => segmentWalkable(meshOf(w, u), [u.x, u.y], [x, y], u.z),
    reaches: (u, [x, y]) => findPath(meshOf(w, u), [u.x, u.y], u.sector, [x, y]) !== null,
    vanish: (u) => {
      u.gone = true
      u.vision = null
      u.watch = null
      u.sight = null
    },
    sound: (u, effect) => shout(w, u, effect),
  }
}

/** The length of the way the unit has left, along the funnel's points. */
export function pathLength(u: Unit): number {
  let [x, y] = [u.x, u.y]
  let length = 0
  for (const [px, py] of u.path) {
    length += Math.hypot(px - x, py - y)
    x = px
    y = py
  }
  return length
}

/** FUN_005da680: a soldier's voice or sound, and its noise if it makes one. */
export function shout(w: Sim, u: Unit, effect: string): void {
  addVoice(w.noises, u, effect)
  w.sounds.push({ effect, volume: 0.75, at: [u.x, u.y] })
}
