// What the patrols' way of walking (walkOrder.ts) asks of the World.

import { segmentWalkable } from '../../nav/navMesh'
import type { WalkHost } from '../../walkOrder'
import { meshOf } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { walkTo } from '../walking/route'

export function walkHost(w: Sim): WalkHost {
  return {
    unit: (id) => w.unit(id),
    clear: (u, [x, y]) =>
      segmentWalkable(meshOf(w, u), [u.x, u.y], [x, y], u.z) &&
      !w.obstacles?.segmentHits([u.x, u.y], [x, y]),
    search: (u, [x, y], speed, run) => {
      u.turnTo = null
      return walkTo(w, u, x, y, run, speed) ? pathLength(u) : null
    },
    goTo: (u, [x, y], speed, run) =>
      w.order({ type: 'moveTo', unit: u.id, x, y, run, speed, direct: true }),
    pace: (u, speed, run) => {
      u.orderSpeed = speed
      u.running = run && !u.crouched
    },
    stop: (u) => w.order({ type: 'stop', unit: u.id }),
    face: (u, angle) => w.order({ type: 'face', unit: u.id, angle }),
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
