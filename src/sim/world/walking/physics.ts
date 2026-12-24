// One step of a body through the physics' phases (docs/motor/navegacion.md): the walls and the
// CHOQ obstacles. The walkers' rules are here; the vehicles', in vehicles/driving.ts.

import { footprintSeed, nextRandom } from '../../footprints'
import { type BodyStep, hullWallStep } from '../../nav/hull'
import {
  type BodyShape,
  locate,
  type Point,
  traceSegment,
  walkerWall,
  type WallHit,
  type WallTouch,
} from '../../nav/navMesh'
import { type Contact, deflect, orbit, slide } from '../../nav/obstacles'
import type { Body } from '../../objects'
import { meshOf } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'

/**
 * What a body brings to the physics' phases (FUN_00440270): its shape, its simulator's answers
 * (the longest step, method 16; crossing sectors, method 17) and its bumper's (at the walls,
 * method 3), and whether the CHOQ elements are run for it.
 */
export interface BodyPhysics {
  shape: BodyShape
  /** The longest step; null, none. */
  maxStep: number | null
  /** Phase 1: where the centre's step from `a` to `b` runs into a wall, if it does. */
  cross(a: Point, b: Point): WallHit | null | undefined
  /** Phase 4: the first wall the body touches and stops at, at (x, y) turned by `angle`. */
  wall(x: number, y: number, angle: number): WallTouch | null
  /** Phase 8. */
  obstacles: boolean
  /**
   * A hull's phase 8 (OURS, `ObstacleField.hullOverlaps`): whether the body at (x, y) turned by
   * `angle` runs into a CHOQ volume. The truck's bumper answers 2 to it (0x45bca0): nothing is left
   * of the step nor of the turn (FUN_0043ec10 at 0x43f062, FUN_004356b0), and it is tried again.
   */
  hullBlocked?(x: number, y: number, angle: number): boolean
}

/** The seed of the physics' generator at every step: "FISICA_SEED" (0x6ddecc, FUN_004367d0). */
export const PHYSICS_SEED = footprintSeed('FISICA_SEED')

/** Draws the physics' next number (FUN_005c0930: 0…32767). */
export function physicsRandom(w: Sim): number {
  const [value, seed] = nextRandom(w.physicsSeed)
  w.physicsSeed = seed
  return value
}

/** The physics' generator starts again from its seed every step (FUN_004367d0). */
export function reseedPhysics(w: Sim): void {
  w.physicsSeed = PHYSICS_SEED
}

/**
 * One step of a body's physics (FUN_00440430 with FUN_00440270): the step and the turn, tried
 * up to three times, each attempt checked in the game's order and corrected by the phase that
 * rejects it. The step is at most `maxStep` long (the simulator's method 16). A step whose
 * centre crosses a wall is cut where it meets it, plus 0.01 back in (phase 1, FUN_00439030). One
 * that ends with the body against a wall that stops it is bent (phase 4, FUN_0043d3d0): a round
 * body slides along it at the radius + 0.1 or goes round its corner at the radius + 0.01
 * (FUN_0043c720 / FUN_0043d110); a hull, as `hullWallStep` says. One that ends touching an
 * obstacle is bent round it (phase 8, FUN_0043ec10 → FUN_0043e9d0); a hull is stopped by it, its
 * step and its turn left at 0 (`hullBlocked`). The first valid attempt is taken, its turn too;
 * with none, the body stays where it is this tick (the simulator's method 12). Only the obstacles
 * are reported: the route follower never hears of walls (MSGA_COLISION_MURO is dropped by the
 * go-to order). Returns them, and the step the simulator is left with: the one of the attempt
 * taken, or the one asked if none was.
 */
export function move(
  w: Sim,
  u: Body & { angle: number; blocked: boolean },
  step: BodyStep,
  physics: BodyPhysics,
): { contacts: Contact[]; step: BodyStep } {
  const random = () => physicsRandom(w)
  const contacts: Contact[] = []
  let { dx: vx, dy: vy, turn } = step
  for (let attempt = 0; attempt < 3; attempt++) {
    const len = Math.hypot(vx, vy)
    if (physics.maxStep !== null && len > physics.maxStep) {
      vx *= physics.maxStep / len
      vy *= physics.maxStep / len
    }
    const cx = u.x + vx
    const cy = u.y + vy
    const angle = u.angle + turn
    const wall = physics.cross([u.x, u.y], [cx, cy])
    if (wall) {
      vx = vx * wall.t + wall.nx * 0.01
      vy = vy * wall.t + wall.ny * 0.01
      continue
    }
    const touched = physics.wall(cx, cy, angle)
    if (touched) {
      const { contact } = touched
      if (contact.kind === 'edge' || contact.kind === 'vertex') {
        const radius = physics.shape.radius
        const bent =
          contact.kind === 'edge'
            ? slide([u.x, u.y], vx, vy, contact, radius)
            : orbit([u.x, u.y], vx, vy, contact.x, contact.y, radius + 0.01, random)
        vx = bent[0]
        vy = bent[1]
      } else {
        const bent = hullWallStep(contact, [cx, cy], { dx: vx, dy: vy, turn }, touched.p, [
          touched.nx,
          touched.ny,
        ])
        vx = bent.dx
        vy = bent.dy
        turn = bent.turn
      }
      continue
    }
    if (physics.hullBlocked?.(cx, cy, angle)) {
      vx = 0
      vy = 0
      turn = 0
      continue
    }
    const contact = physics.obstacles ? w.obstacles?.contact(cx, cy, u.z, u) : null
    if (contact) {
      contacts.push(contact)
      const bent = deflect(contact, [u.x, u.y], vx, vy, u, random)
      vx = bent[0]
      vy = bent[1]
      continue
    }
    u.x = cx
    u.y = cy
    u.angle = ((angle % 360) + 360) % 360
    u.blocked = false
    return { contacts, step: { dx: vx, dy: vy, turn } }
  }
  u.blocked = true
  return { contacts, step }
}

/**
 * How a walker goes through the physics' phases: a round body of its radius, a step no longer
 * than that (SimPeaton method 16), its centre crossing only where it can step
 * (`traceSegment`), the walker's bumper at the walls (`walkerWall`) and the CHOQ elements.
 */
export function walkerPhysics(w: Sim, u: Unit): BodyPhysics {
  const mesh = meshOf(w, u)
  return {
    shape: { kind: 'circle', radius: u.radius },
    maxStep: u.radius,
    cross: (a, b) => traceSegment(mesh, a, b, u.z),
    wall: (x, y) => walkerWall(mesh, x, y, u.z, u.radius, locate(mesh, x, y, u.z), u.sector),
    obstacles: true,
  }
}
