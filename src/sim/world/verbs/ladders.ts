// The ladders (docs/motor/escalar.md): who can use one, and starting to climb it.

import { climbsUp, startClimb } from '../../climb'
import { LADDER, ladderStance } from '../../ladder'
import type { WorldObject } from '../../objects'
import { updateSector } from '../ground'
import type { Sim } from '../internals'
import { requestPose, SEQ } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import { climbClaim, endClimb, idleClimb } from './climbing'

/**
 * A ladder on its wall (not in state 5), for a commando on foot whose use mask meets the
 * ladder's (acEscala's 0x101, auUsar's 0x1: FUN_005de3f0). Rolled up too: auUsar goes to it
 * and touches it, and the ladder answers (`ladderTouch`), unrolling or not.
 */
export function canUseLadder(u: Unit, o: WorldObject): boolean {
  if (!o.ladder?.wall || o.state === LADDER.none) return false
  if (u.aboard || u.house || u.holder !== null || u.diving) return false
  return (o.masks.use & u.masks.use) !== 0
}

/**
 * MSG_SOY_UNA_ESCALA reaches the commando (FUN_00560bf0): AuEscalar becomes its action
 * (FUN_00560100) and takes the message (FUN_00428f50, state 0): of the ladder's two edges, the
 * one of its side (`ladderStance`), and the commando is put by the ladder on that side, its
 * radius and 0.1 from the wall's line, at its own height; then MSGO_MOTOR_SETTREPAR with the
 * ladder's flag (FUN_00428ce0): up if the other side is not lower, down otherwise. If the motor
 * starts climbing (`startClimb`, which does not ask whether the edge is climbable): state 4, and
 * going up it asks for ESCALAR_EMPIEZA; from then on it is a wall's climb. If not: IM, and it is
 * over. Without AuEscalar, nothing.
 */
export function startLadderClimb(w: Sim, u: Unit, o: WorldObject): void {
  const climb = u.climb
  const wall = o.ladder?.wall
  if (!climb || !wall || !u.arbiter || climb.state === 4) return
  if (!w.giveWay(u)) return
  const claim = climbClaim(u)
  if (!u.arbiter.claim(claim)) {
    u.arbiter.release(claim)
    return
  }
  const { edge, point } = ladderStance(wall, u.radius, u.z)
  endOrder(u)
  u.turnTo = null
  u.x = point[0]
  u.y = point[1]
  updateSector(w, u)
  Object.assign(climb, idleClimb(climb.walls), { state: 4, ladder: o.id, edge })
  if (u.kit) u.kit.climbing = true
  const up = climbsUp(w.mesh, edge, u.x, u.y, u.z)
  const motor = startClimb(w.mesh, w.climbable, edge, up, u, true)
  if (!motor) {
    endClimb(w, u, climb, 'IM')
    return
  }
  climb.motor = motor
  if (up) requestPose(u, SEQ.climbStart, 1)
  else climb.animating = true
}
