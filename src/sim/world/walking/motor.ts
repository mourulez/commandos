// The motor of the characters that walk: what it asks for each tick, how fast, and the end of an
// order.

import { CRAWL_SPEED, WALK_SPEED } from '../../constants'
import type { Unit } from '../unit'

export type MoveMode = 'walk' | 'run' | 'crawl'

/**
 * What a pedestrian's motor asks its simulator for this tick (FUN_00461220): a step, u/tick, and a
 * turn, degrees, the whole of it (the simulator clamps it). `facing`: the turn is one in place to
 * the angle it was told (`turnTo`). `route`: the motor ends the tick driving along a route (state
 * 3, sub-state 2 or 3), which turns phase 4 off (`setPhaseMask`).
 */
export interface MotorStep {
  dx: number
  dy: number
  turn: number
  facing: boolean
  route: boolean
}

/**
 * What the game's route follower keeps to avoid repeating a failed local search: a count of the
 * messages it has received, when and where it last failed, and against which obstacle.
 */
export interface FollowerMemory {
  messages: number
  failAt: number
  /** `Obstacle.id` of the last failed search, null for none. */
  failObstacle: string | null
  failX: number
  failY: number
  /** Ticks the unit has stood on the point it was given (follower `[5]`, FUN_0048e790). */
  onTarget: number
}

export const freshFollower = (): FollowerMemory => ({
  messages: 0,
  failAt: -100,
  failObstacle: null,
  failX: 0,
  failY: 0,
  onTarget: 0,
})

/** How the unit moves now. */
export function moveMode(u: Unit): MoveMode {
  return u.crouched ? 'crawl' : u.running ? 'run' : 'walk'
}

/** World units per tick for the unit's posture and order, before the water factor. */
export function baseSpeed(u: Unit): number {
  if (u.crouched) return CRAWL_SPEED
  return u.orderSpeed ?? (u.running ? u.runSpeed : WALK_SPEED)
}

/** The order is over: done, given up or stopped (FUN_0048d750, FUN_0048d060). */
export function endOrder(u: Unit): void {
  dropGoto(u)
  u.destination = null
  u.path = []
  u.leg = -1
  u.grid = null
  u.running = false
}

/**
 * How the route follower's walk to (x, y) ended (FUN_0048d750): nearer than 10 to its end, it got
 * there (MSGA_BUSCADOR_LLEGADA, FUN_004e85d0); farther, it was left
 * (MSGA_BUSCADOR_CRISIS_POR_SABOTAJE_EN_SECTOR). The end of the route is not (x, y) when an order
 * cannot end there (`findPath`).
 */
export function routeDone(u: Unit, x: number, y: number): boolean {
  const near = (px: number, py: number) => (px - u.x) ** 2 + (py - u.y) ** 2 < 100
  return near(x, y) || (u.route !== null && near(u.route.goal[0], u.route.goal[1]))
}

/**
 * The motor could not take the body to its point: MSGA_MOTOR_CRISIS, an edge it cannot go along
 * (`planEdge`), or MSGA_MOTOR_DESTINOINALCANZABLE.
 */
export type MotorFailure = 'crisis' | 'unreachable'

/**
 * That message, to who may have sent it there: the soldier's brain (FUN_004dd910, `+0x170`) and
 * its patrol's actions. The route follower has its own (`unreachable`).
 */
export function motorFailed(u: Unit, failure: MotorFailure): void {
  if (u.brain) u.brain.blocked = true
  u.behaviour?.motorFailed?.(failure)
}

/** Another kind of order replaces the GOTO (the motor leaves state 3, sub-state 1). */
export function dropGoto(u: Unit): void {
  u.goto.pending = false
  u.goto.round.active = false
}
