// Each character's tick in the first pass of the physics: what its motor asks for and its simulator
// makes of it (walker.ts).

import { frameAt } from '../../animation'
import { MAX_TURN_PER_TICK } from '../../constants'
import {
  answersWalls,
  asksToMove,
  closeWalkerTick,
  freshWalkerSim,
  integrateWalker,
  setPhaseMask,
} from '../../walker'
import { radians } from '../angles'
import { inPhysics } from '../bodies'
import { updateSector } from '../ground'
import type { Sim } from '../internals'
import { idle, playPose, SEQ, setSequence, updateTransition } from '../poses'
import type { Unit } from '../unit'
import { drive } from '../vehicles/driving'
import { climbStep } from '../verbs/climbing'
import { gotoContact, gotoStalled } from './gotoMotor'
import type { MotorStep } from './motor'
import { move, walkerPhysics } from './physics'
import { bumped, unreachable, walk } from './route'

/** More stuck ticks than this make the motor give up on its point (FUN_00435d80). */
const STALL_TICKS = 16

/** More free ticks than this reset the stuck count (FUN_00435d80). */
const FREE_TICKS = 4

/**
 * The unit's tick: its motor says what it wants (the order's step, the turn it was told, or
 * nothing), then its pedestrian simulator goes through the first pass of the physics
 * (`walkerStep`). Returns whether it did: those are the ones the contacts' pass corrects and the
 * simulator's end of tick closes (`closePhysics`).
 */
export function update(w: Sim, u: Unit): boolean {
  u.stepDistance = 0
  // In a vehicle it goes with it (`followCraft`, once the vehicles have moved); in a house it
  // is out of the world.
  if (u.aboard || u.house) {
    u.sim = freshWalkerSim()
    return false
  }
  if (u.vehicle || u.climb?.motor) {
    // A boat has its own simulator; a climber is moved by the climbing motor (OURS: with no
    // physics, `climbStep`). OURS: the pedestrian's simulator is left at rest.
    if (u.vehicle) drive(w, u, u.vehicle)
    else climbStep(w, u, u.climb!, u.climb!.motor!)
    u.sim = freshWalkerSim()
    countStall(w, u, false)
    return false
  }
  const motor: MotorStep = { dx: 0, dy: 0, turn: 0, facing: false, route: false }
  let walking = false
  if (u.held) {
    // Stopped by an action this tick: it stands, with its order kept.
    u.held = false
    idle(u, motor)
  } else if (u.transition) updateTransition(u)
  else if (u.path.length > 0) {
    walking = true
    walk(w, u, motor)
  } else idle(u, motor)
  // The end of MotorAndante's method 16 (FUN_00449ed0), whatever its state: more than 11 ticks
  // after it last drove round something, it no longer remembers it.
  if (w.tick - u.goto.round.tick > 11) u.goto.round.mode = 0
  // Out of the physics' list (camouflaged, a body) the physics does not move it at all
  // (FUN_004406a0 goes through that list, nor does its method 10 count). OURS: its simulator
  // is left at rest.
  if (!inPhysics(u)) {
    u.sim = freshWalkerSim()
    return false
  }
  walkerStep(w, u, motor, walking)
  return true
}

/**
 * The first pass of the physics for a pedestrian (FUN_004406a0 → SimPeaton methods 9, 13, 15
 * and 14, then FUN_00440430), with what its motor asked this tick (FUN_00461220 → FUN_004354e0):
 * - whether it asked to move (`sim.moving`, `+0xa4`, copied to the bumper by method 9);
 * - the motor's mask of phases (`setPhaseMask`): along a route the bumper does not answer the
 *   walls (phase 4), so the body goes on into them and only its centre is kept out (phase 1);
 *   nor, once the route is over, while it still touches one;
 * - the velocity of the tick (`integrateWalker`, method 15): the step is the simulator's, not the
 *   motor's, so the unit speeds up, slows down and runs on after it stops;
 * - the turn is the motor's (below 0.001°, none) clamped to 45° (method 16);
 * - that step, turn included, through the phases (`move`). A valid attempt moves and turns the
 *   unit and is kept as its velocity; with none, it neither moves nor turns, and the velocity
 *   stays as it was (method 12 only marks it blocked).
 * Then the CHOQ contacts go to the route follower, and the walking animation advances with the
 * displacement along the facing (FUN_00582d50) while there is an order.
 */
function walkerStep(w: Sim, u: Unit, motor: MotorStep, walking: boolean): void {
  const sim = u.sim
  sim.moving = asksToMove(motor.dx, motor.dy, motor.turn)
  integrateWalker(sim, motor.dx, motor.dy)
  let turn = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, motor.turn))
  if (Math.abs(turn) < 0.001) turn = 0
  sim.turn = turn
  setPhaseMask(sim, motor.route)
  const physics = walkerPhysics(w, u)
  const answers = answersWalls(sim)
  const wall = physics.wall
  // Method 3 marks a wall that would stop the body (`parachoques+0x28 |= 4`) before it looks
  // at the answers turned off (FUN_00460de0).
  physics.wall = (x, y, angle) => {
    const touched = wall(x, y, angle)
    if (touched) sim.wallTouched = true
    return answers ? touched : null
  }
  const x0 = u.x
  const y0 = u.y
  const angle0 = u.angle
  const step = move(w, u, { dx: sim.vx, dy: sim.vy, turn }, physics)
  sim.vx = step.step.dx
  sim.vy = step.step.dy
  const dx = u.x - x0
  const dy = u.y - y0
  if (walking || dx !== 0 || dy !== 0) updateSector(w, u)
  // Each contact goes to the motor (method 33, `gotoContact`; OURS: not a vehicle's hull, whose
  // contact in the game is a bicho's, method 34, with its simulator's priority, not read) and
  // to the route follower.
  for (const contact of step.contacts) {
    if (!w.obstacles?.obstacles[contact.obstacle]?.dynamic) gotoContact(w, u, contact)
    bumped(w, u, `choq:${contact.obstacle}`)
  }
  u.stepDistance = Math.hypot(dx, dy)
  // Turned in place to the angle it was told (`face`, MotorAndante state 2).
  if (motor.facing && u.angle !== angle0) u.heading = u.angle
  if (!walking) return

  // The game advances the clock by the displacement projected on the facing (FUN_00582d50).
  const facing = radians(u.angle)
  const travelled = dx * Math.cos(facing) + dy * Math.sin(facing)
  if (u.pose) playPose(u, travelled)
  else {
    const name = u.crouched ? SEQ.crawl : u.running ? SEQ.run : SEQ.walk
    if (u.sequence !== name) setSequence(u, name)
    u.distancePos += travelled
    const seq = u.sequences[name]
    u.frame = seq ? frameAt(u.distancePos, seq.distance, seq.frames, seq.loop) : 0
  }
  if (u.path.length === 0) u.running = false
}

/**
 * FUN_00435d80, each tick: a tick is stuck when no attempt of the step was valid, or when the
 * motor asked to move and the corrected step is nothing (under 0.01 long and 0.01° of turn).
 * After more than STALL_TICKS stuck ticks (with no more than FREE_TICKS free ones in between)
 * the simulator stops (its velocity to nothing) and the motor gives up (FUN_004441a0): it stops
 * with its point pending, which sends MSGA_MOTOR_DESTINOINALCANZABLE to the route follower
 * (FUN_004421c0).
 */
function countStall(w: Sim, u: Unit, stuck: boolean): void {
  if (stuck) u.stall.stuck++
  else u.stall.free++
  if (u.stall.stuck > STALL_TICKS) {
    u.stall = { stuck: 0, free: 0 }
    u.sim.vx = 0
    u.sim.vy = 0
    if (u.goto.pending) gotoStalled(u)
    else unreachable(w, u)
  }
  if (u.stall.free > FREE_TICKS) u.stall = { stuck: 0, free: 0 }
}

/**
 * The third pass of the physics (FUN_004406a0): each simulator's method 10 (FUN_00461c90 →
 * FUN_00435d80) keeps its velocity, contacts' corrections included, as the last one, and
 * counts the stuck ticks.
 */
export function closePhysics(w: Sim, walkers: readonly Unit[]): void {
  for (const u of walkers) countStall(w, u, closeWalkerTick(u.sim, u.blocked))
}
