// Climbing (AuEscalar, docs/motor/escalar.md): the walls' faces a tap finds, going to one, and the
// climb, a wall's or a ladder's.

import { finished } from '../../animation'
import { CHARISMA, type MotorClaim } from '../../arbiter'
import {
  CLIMB_TURN_TICKS,
  type ClimbEdge,
  climbFoot,
  type ClimbMotor,
  climbsUp,
  faceHit,
  faceWall,
  landing,
  startClimb,
  stepClimb,
  turnClimb,
  type WallFace,
  wallFaces,
} from '../../climb'
import { UNIT_RADIUS } from '../../constants'
import type { Point } from '../../nav/navMesh'
import type { Command } from '../../world'
import { claimOf, say } from '../actions'
import { wrap180 } from '../angles'
import { updateSector } from '../ground'
import type { Sim } from '../internals'
import { idle, playPose, requestPose, SEQ } from '../poses'
import type { Unit, UnitInit } from '../unit'
import { endOrder } from '../walking/motor'
import { walkTo } from '../walking/route'

/**
 * AuEscalar climbing a wall or a ladder (ClassAUEscalar, docs/motor/escalar.md): every commando
 * with auEscalar climbs the ladders; only one with `.ESCALAMUROS SI` the walls. Its state
 * (`+0x28`): 0 idle, 2 walking to the foot of the wall, 3 turning to it, 4 climbing (the motor's
 * `climb`). A ladder starts it straight in 4 (FUN_00428f50).
 */
export interface ClimbAction {
  /** `.ESCALAMUROS SI` (bit 1 of `bicho+0x30c`): it climbs walls too. */
  readonly walls: boolean
  state: 0 | 2 | 3 | 4
  /** The ladder it climbs (`+0x190`), or null: a wall. */
  ladder: string | null
  /** The edge it goes to climb (`+0x30`…), on the side it starts from. */
  edge: ClimbEdge | null
  /** Where it walks to: CLIMB_FOOT into that side from the tapped point. */
  foot: Point | null
  /** State 3: the facing it turns to (`+0x168`) and the ticks it still waits for it (`+0x16c`). */
  angle: number
  ticks: number
  /**
   * `+0x99`: the climbing animation is on (ESCALAR_EMPIEZA and its loop); cleared when it asks for
   * ESCALAR_FIN, which asks for ESCALAR_EMPIEZA again if it goes on climbing.
   */
  animating: boolean
  /** The motor's climbing (MotorAliado mode 4); null when it is not climbing. */
  motor: ClimbMotor | null
}

/** AuEscalar with nothing to do (its method 13, FUN_004285a0). */
export const idleClimb = (walls: boolean): ClimbAction => ({
  walls,
  state: 0,
  ladder: null,
  edge: null,
  foot: null,
  angle: 0,
  ticks: 0,
  animating: false,
  motor: null,
})

/**
 * AuEscalar's walk is over (its "ir a"'s bit 1, OURS: as the route follower ends) if it ended
 * within this of the point it walked to: the body's radius and CLIMB_FOOT, since the walker stops
 * against the wall before it reaches the point. Farther, the walk failed (bit 2).
 */
const CLIMB_REACHED = UNIT_RADIUS + 6

/**
 * AuEscalar climbs the ladders, and the walls only with `.ESCALAMUROS SI` (bit 1 of
 * `bicho+0x30c`).
 */
export function bindClimb(u: Unit, init: UnitInit): void {
  if (u.kit?.charisma.AUESCALAR !== undefined) u.climb = idleClimb(!!init.kit?.climbsWalls)
}

/** AuEscalar's claim on the motor: its `.CARISMA`. */
export function climbClaim(u: Unit): MotorClaim {
  return claimOf(u, 'auEscalar', u.kit?.charisma.AUESCALAR ?? CHARISMA.player)
}

/** The walls' faces (`wallFaces`), none without a projection. */
function wallFaceList(w: Sim): WallFace[] {
  if (!w.faces) {
    const project = w.project
    w.faces = project ? wallFaces(w.mesh, w.climbable, project) : []
  }
  return w.faces
}

/**
 * The wall a tap at map pixel (mx, my) finds for this commando to climb (FUN_005de580, with the
 * list of faces FUN_00570500 builds and FUN_005703d0's hit test), or null: it has to climb walls
 * (`.ESCALAMUROS SI`), be alive and on foot, and not be climbing already (AuEscalar's method 10
 * refuses in its state 4: there the tap is a point, which turns it back or not). The first face
 * that holds the tap, and the point on it.
 */
export function wallAt(
  w: Sim,
  unitId: string,
  mx: number,
  my: number,
): { face: number; x: number; y: number; z: number } | null {
  const u = w.unit(unitId)
  const climb = u?.climb
  if (!u || !climb?.walls || u.death || u.aboard || u.house || u.holder !== null) return null
  if (climb.state === 4) return null
  const faces = wallFaceList(w)
  for (let i = 0; i < faces.length; i++) {
    const hit = faceHit(w.mesh, faces[i]!, mx, my)
    if (hit) return { face: i, x: hit[0], y: hit[1], z: hit[2] }
  }
  return null
}

/**
 * Whether this commando is on a wall (AuEscalar in its state 4): a tap on the map is the
 * climb's (`climbTurn`), not a point to walk to, nor a wall, nor an element (FUN_005e0570 gives
 * it to the action that runs).
 */
export function climbing(w: Sim, unitId: string): boolean {
  const u = w.unit(unitId)
  return !!u && !u.death && u.climb?.state === 4
}

/**
 * A tap on a wall's face (FUN_005de580): the commando's current action is cancelled (methods 10
 * and 13) and AuEscalar becomes its action (action 0x29), with MSGA_ESCALAMURO (FUN_00428870):
 * of the face's edge and its twin, it takes the one of the side it climbs from (`climbFoot`),
 * and walks to CLIMB_FOOT from the tapped point into that side, saying MV (method 24); state 2.
 */
export function startClimbing(w: Sim, u: Unit, c: Extract<Command, { type: 'climb' }>): void {
  const climb = u.climb
  const face = wallFaceList(w)[c.face]
  if (!climb || !face || !u.arbiter || u.holder !== null || climb.state === 4) return
  if (!w.giveWay(u)) return
  const foot = climbFoot(w.mesh, face, [c.x, c.y, c.z], u.z)
  const claim = climbClaim(u)
  if (!foot || !u.arbiter.claim(claim)) {
    u.arbiter.release(claim)
    return
  }
  Object.assign(climb, idleClimb(climb.walls), { state: 2, edge: foot.edge, foot: foot.point })
  if (u.kit) u.kit.climbing = true
  say(w, u, 'MV')
  walkTo(w, u, foot.point[0], foot.point[1], false, undefined, foot.sector)
}

/**
 * AuEscalar is over (method 13, FUN_004285a0): on its way, the walk stops; turning, so does the
 * turn; climbing, the motor lets go (MSGO_MOTOR_SETTREPAR 0) and the animation it asked for goes.
 * It says `line`, if any.
 */
export function endClimb(w: Sim, u: Unit, climb: ClimbAction, line: 'NM' | 'IM' | null): void {
  if (climb.state === 2) endOrder(u)
  if (climb.state === 3) u.turnTo = null
  if (climb.state >= 3) u.pose = null
  if (climb.motor) updateSector(w, u)
  Object.assign(climb, idleClimb(climb.walls))
  if (u.kit) u.kit.climbing = false
  u.arbiter?.release(climbClaim(u))
  if (line) say(w, u, line)
}

/**
 * One tick of AuEscalar (FUN_00429600), by its state:
 * - 2: walking to the wall. Arrived (`CLIMB_REACHED`), it turns its face to the edge
 *   (FUN_00428700: MSGO_MOTOR_SETANG, against the edge's normal), with CLIMB_TURN_TICKS to wait;
 *   then 3. The walk failed: IM, and it is over.
 * - 3: facing the wall, or once the wait has run out, it holds ANDAR's first frame (speed 0) and
 *   sends MSGO_MOTOR_SETTREPAR (FUN_00428ce0): up if the other side, where its point meets the
 *   edge's line, is not lower than it (`climbsUp`), down otherwise. If the motor starts climbing
 *   (`startClimb`): state 4, and going up it asks for ESCALAR_EMPIEZA. If not: IM, and it is over.
 * - 4: once the motor no longer climbs, NM, and it is over (`endClimb`). Meanwhile it asks for
 *   the animation by the motor's phase (FUN_00428260): going up or down the wall (7, 12),
 *   ESCALAR_EMPIEZA if it was not on; getting over the top (8), ESCALAR_FIN; getting down from it
 *   (11), ESCALAR_FIN backwards.
 */
export function stepClimbing(w: Sim, u: Unit, climb: ClimbAction): void {
  const edge = climb.edge!
  if (climb.state === 2) {
    if (u.path.length > 0) return
    const [fx, fy] = climb.foot!
    if (Math.hypot(fx - u.x, fy - u.y) > CLIMB_REACHED) {
      endClimb(w, u, climb, 'IM')
      return
    }
    climb.angle = faceWall(edge)
    u.turnTo = climb.angle
    climb.ticks = CLIMB_TURN_TICKS
    climb.state = 3
    return
  }
  if (climb.state === 3) {
    if (Math.abs(wrap180(u.angle - climb.angle)) >= 0.001 && climb.ticks-- >= 1) return
    u.turnTo = null
    requestPose(u, SEQ.walk, 0)
    const up = climbsUp(w.mesh, edge, u.x, u.y, u.z)
    const motor = startClimb(w.mesh, w.climbable, edge, up, u)
    if (!motor) {
      endClimb(w, u, climb, 'IM')
      return
    }
    climb.motor = motor
    climb.state = 4
    if (up) requestPose(u, SEQ.climbStart, 1)
    else climb.animating = true
    return
  }
  const m = climb.motor
  if (!m) {
    endClimb(w, u, climb, 'NM')
    return
  }
  if (m.phase === 7 || m.phase === 12) {
    if (!climb.animating) requestPose(u, SEQ.climbStart, 1)
    climb.animating = true
  } else if (m.phase === 8 || m.phase === 11) {
    if (climb.animating) requestPose(u, SEQ.climbEnd, m.phase === 8 ? 1 : -1)
    climb.animating = false
  } else climb.animating = true
}

/**
 * MSGA_ACTUASOBREPUNTO to AuEscalar while it climbs (FUN_00429260 → FUN_00429110): up if the
 * commando is not above the tapped point on the screen, down if it is (`turnClimb`). Called off
 * (down while it still turns to the wall), the motor stops where it is.
 */
export function turnClimbTo(w: Sim, u: Unit, climb: ClimbAction, my: number): void {
  const m = climb.motor
  if (!m || !w.project) return
  const [, uy] = w.project(u.x, u.y, u.z)
  if (turnClimb(m, !(uy < my), u.z) === 'over') climb.motor = null
}

/**
 * The motor's tick while it climbs (MotorAliado mode 4, `stepClimb`): the body goes up or down
 * the wall with no physics, and the animation the action asked for plays, from a chain on to the
 * next sequence (ESCALAR_EMPIEZA to ESCALAR_CICLICO). Over, it stands on the sector under it.
 */
export function climbStep(w: Sim, u: Unit, climb: ClimbAction, m: ClimbMotor): void {
  const x0 = u.x
  const y0 = u.y
  const over = stepClimb(m, u)
  u.heading = u.angle
  u.stepDistance = Math.hypot(u.x - x0, u.y - y0)
  if (over) {
    climb.motor = null
    const s = landing(w.mesh, m)
    if (s >= 0) u.sector = s
    updateSector(w, u)
  }
  if (!u.pose) {
    idle(u)
    return
  }
  playPose(u)
  // A chain plays on into its next sequence (forwards) or back into the one it comes from
  // (backwards, ASSUMPTION), at the same pace.
  const pose = u.pose
  const seq = u.sequences[pose.name]
  if (!seq) return
  if (pose.speed > 0 && seq.to && u.sequences[seq.to] && finished(seq, 0, u.timePos))
    u.pose = { name: seq.to, speed: pose.speed }
  else if (pose.speed < 0 && seq.from && u.sequences[seq.from] && u.timePos <= 0)
    u.pose = { name: seq.from, speed: -pose.speed }
}
