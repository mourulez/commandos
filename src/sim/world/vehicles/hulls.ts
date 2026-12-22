// The vehicles as bodies on the map: whether they can be got into, and their hulls as obstacles.

import { RUIN } from '../../destructible'
import type { Point } from '../../nav/navMesh'
import { type Obstacle, ObstacleField } from '../../nav/obstacles'
import { RAFT, type WorldObject } from '../../objects'
import type { Sim } from '../internals'

/**
 * The vehicle is where it can be got into and driven: on the map and, the raft, unfolded on
 * the water.
 */
export function drivable(o: WorldObject): boolean {
  if (o.holder !== null || !o.shown || o.removed || wrecked(o)) return false
  return o.kind !== 'raft' || o.state === RAFT.afloat
}

/**
 * The vehicle is blowing up or blown up (its acExplotaVeh has given way): ClassAcExplotaBase's
 * start (FUN_005018f0, with FUN_00506290) takes it out of the world's lists and sends it
 * MSG_DESACTUAR. OURS: nobody gets into it or drives it any more, and its motor stops.
 */
function wrecked(o: WorldObject): boolean {
  return o.wreck !== null && o.wreck.state !== RUIN.standing
}

/** Its hull (`.VOLCOLISION`), turned by its angle, where it is; null without one. */
export function hullOf(o: WorldObject): Point[] | null {
  const hull = o.craft?.vehicle.hull
  if (!hull || hull.length < 3) return null
  const a = (o.angle * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return hull.map(([x, y]) => [o.x + x * cos - y * sin, o.y + x * sin + y * cos] as Point)
}

/**
 * The vehicles' hulls (their `.VOLCOLISION` polygons, turned by their angle, where they are),
 * as obstacles the walkers bump into and go round: OURS, for phase 0x10 of the physics (a
 * walker against a polygonal bicho, FUN_0043db30, not read) with what phase 8 does with a CHOQ
 * polygon. They are `dynamic`: lines of sight and of fire go through them, as the game's
 * straight-line test only sees the SEC and the CHOQ. Rebuilt when one moves.
 */
export function placeHulls(w: Sim): void {
  const hulls: Obstacle[] = []
  for (const o of w.objects) {
    // A wreck stays where it is, solid (OURS).
    if (o.kind === 'raft' || !(drivable(o) || (wrecked(o) && o.shown))) continue
    const polygon = hullOf(o)
    if (!polygon) continue
    hulls.push({
      id: `object:${o.id}`,
      dynamic: true,
      x: o.x,
      y: o.y,
      z: o.z,
      height: o.height,
      polygon,
      radius: o.craft!.vehicle.radius,
    })
  }
  const key = hulls.map((h) => `${h.x},${h.y},${h.polygon![0]}`).join(';')
  if (key === w.hullKey) return
  w.hullKey = key
  const all = [...w.choq, ...hulls]
  w.obstacles = all.length ? new ObstacleField(all) : null
}
