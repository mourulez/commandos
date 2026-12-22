// The plain tap on an element (auUsar): what a commando can use, and going to it. What each thing
// does then is its own module's: houses.ts, vehicles/boarding.ts, ladders.ts, touch.ts.

import { CHARISMA, type MotorClaim } from '../../arbiter'
import { ladderApproach } from '../../ladder'
import { locate } from '../../nav/navMesh'
import { inReach, lying, USE_BARREL } from '../../objects'
import { claimOf, say } from '../actions'
import { angleTo } from '../angles'
import { canEnter, standingHouse, stepHouse } from '../houses'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { boardingPoint, canBoard, stepBoard } from '../vehicles/boarding'
import { endOrder } from '../walking/motor'
import { walkTo } from '../walking/route'
import { canDiveTo, startDiveTo } from './dive'
import { canUseLadder } from './ladders'
import { type Reach, stepReach } from './reach'
import { actOn } from './touch'

/**
 * The bits of an object's use mask a plain tap acts on (`World.canUse`): the barrel's. Vehicles
 * and houses have their own check (`canBoard`, `canEnter`); the rest of auUsar (switches…) is not
 * modelled, so a tap on them is a point.
 */
const HANDLED_USE = USE_BARREL

/** auUsar (ClassAUUsar), started by a plain tap on an element the commando can use. */
export interface UseAction extends Reach {
  /** The object, or the house (`house`). */
  object: string
  /**
   * A vehicle's or a house's: the point it gets in from (MSGA_POS_SUBIDA: FUN_00538de0, a house's
   * `.XYZENTRADA`), which it walks to instead of the element. Null for the others.
   */
  board: [number, number] | null
  /**
   * Into a house (`stepHouse`): `state` 2 walks to its door, 3 waits for it (acUsaHab's state 3,
   * `ticks` its count `+0x64`).
   */
  house?: boolean
  /**
   * To a ladder (`stepLadderUse`): `board` is the point of its side that MSGA_ESCALA_GET_PUNTOS
   * gives (FUN_00432720, `ladderApproach`), which it walks to.
   */
  ladder?: boolean
}

/** auUsar's claim on the motor: its `.CARISMA`. */
export function useClaim(u: Unit): MotorClaim {
  return claimOf(u, 'auUsar', u.kit?.charisma.AUUSAR ?? CHARISMA.player)
}

/**
 * A plain tap on this object is an action of this commando, not a point to walk to: the
 * interface's check (FUN_005de3f0), `elemento+0x23c & comando+0x304`, on the bits the world
 * models (the barrel's). The object has to be on the map and shown, and no verb may be running:
 * then the tap is the running action's (FUN_005e0570).
 */
export function canUse(w: Sim, unitId: string, objectId: string): boolean {
  const u = w.unit(unitId)
  if (!u?.kit || u.death) return false
  if (u.kit.running !== null && u.verb && u.verb.phase !== 'end') {
    const o = w.object(objectId)
    return !!o && canDiveTo(u, o)
  }
  const h = standingHouse(w, objectId)
  if (h) return canEnter(w, u, h)
  const o = w.object(objectId)
  if (!o || !lying(o)) return false
  if (o.craft) return canBoard(u, o, o.craft)
  if (o.ladder) return canUseLadder(u, o)
  return (o.masks.use & u.masks.use & HANDLED_USE) !== 0
}

/**
 * The element a commando is on its way to use, or null: auUsar's (`use`), or the one AuBucear
 * goes to (`+0x19c`, while `+0x16c`).
 */
export function usingElement(w: Sim, unitId: string): string | null {
  const u = w.unit(unitId)
  if (!u) return null
  if (u.use) return u.use.object
  const dive = u.verb
  return u.diving && dive?.verb === 'TRAJEBUZO' && dive.phase === 'hold' ? dive.object : null
}

/**
 * A plain tap on an element the commando can use (FUN_005e0570 → FUN_005de4d0): its current
 * action is replaced by auUsar (action 44), which walks to it, turns to it and touches it
 * (FUN_00432c60: MSG_ACTUASOBRE), as the hand does. It says MV as it starts walking (method 23).
 */
export function startUse(w: Sim, u: Unit, objectId: string): void {
  if (!canUse(w, u.id, objectId) || !u.arbiter) return
  const h = standingHouse(w, objectId)
  const o = h ? null : w.object(objectId)
  if (!h && !o) return
  if (o && u.verb && canDiveTo(u, o)) {
    startDiveTo(w, u, u.verb, o)
    return
  }
  if (!w.giveWay(u)) return
  const claim = useClaim(u)
  if (!u.arbiter.claim(claim)) {
    u.arbiter.release(claim)
    return
  }
  if (h) {
    // A house's MSGA_POS_SUBIDA is its seat's `.ENTRADA`, its `.XYZENTRADA` (FUN_005392e0).
    const [x, y, z] = h.entry
    const board: [number, number] = [x, y]
    u.use = { state: 2, object: h.id, unit: null, ticks: 0, angle: 0, board, house: true }
    say(w, u, 'MV')
    const sector = locate(w.mesh, x, y, z)
    walkTo(w, u, x, y, false, undefined, sector >= 0 ? sector : undefined)
    return
  }
  if (!o) return
  if (o.ladder?.wall) {
    // MSGA_ESCALA_GET_PUNTOS: the foot of the ladder on its side (FUN_00432720).
    const at = ladderApproach(w.mesh, o.ladder.wall, u.radius, u.z)
    const board: [number, number] = [at.point[0], at.point[1]]
    u.use = { state: 2, object: o.id, unit: null, ticks: 0, angle: 0, board, ladder: true }
    say(w, u, 'MV')
    walkTo(w, u, board[0], board[1], false, undefined, at.sector)
    return
  }
  if (o.craft) {
    const board = boardingPoint(w, u, o)
    if (!board) {
      u.arbiter.release(claim)
      say(w, u, 'IM')
      return
    }
    u.use = { state: 2, object: o.id, unit: null, ticks: 0, angle: 0, board }
    say(w, u, 'MV')
    walkTo(w, u, board[0], board[1], false)
    return
  }
  u.use = { state: 2, object: o.id, unit: null, ticks: 0, angle: 0, board: null }
  if (inReach(u, o)) return
  say(w, u, 'MV')
  walkTo(w, u, o.x, o.y, false)
}

/**
 * One tick of auUsar (FUN_00432c60): to the element, and then it touches it. Returns whether it is
 * over.
 */
export function stepUse(w: Sim, u: Unit, use: UseAction): boolean {
  if (use.house) return stepHouse(w, u, use)
  if (use.ladder) return stepLadderUse(w, u, use)
  if (use.board) return stepBoard(w, u, use, use.board)
  const step = stepReach(w, u, use)
  if (step === 'busy') return false
  const o = w.object(use.object)
  if (step === 'there' && o) actOn(w, u, o)
  return true
}

/**
 * auUsar on its way to a ladder (FUN_00432c60), by its state:
 * - 2: walking to the ladder's foot on its side (`ladderApproach`). Once the walk is over (its
 *   "ir a"'s end, `+0x164`): within reach of the ladder (FUN_0055aca0, `inReach`: its body is
 *   the wall's height and more, so from the top too), it stops and turns to it (FUN_00432410:
 *   the angle kept, a counter of 3); then 5. Not within reach, it gives up (method 13).
 * - 5: facing it within 5°, or once the counter has gone below 0, it touches it
 *   (MSG_ACTUASOBRE): the ladder answers (`actOn`).
 * The ladder gone off the map (or off its wall), it gives up. Returns whether it is over.
 */
function stepLadderUse(w: Sim, u: Unit, use: UseAction): boolean {
  const o = w.object(use.object)
  if (!o?.ladder?.wall || !lying(o)) {
    endOrder(u)
    return true
  }
  if (use.state === 2) {
    if (u.path.length > 0) return false
    if (!inReach(u, o)) return true
    endOrder(u)
    use.angle = angleTo(u, o.x, o.y)
    u.turnTo = use.angle
    use.ticks = 3
    use.state = 5
    return false
  }
  if (Math.abs(u.angle - use.angle) >= 5 && use.ticks-- >= 1) return false
  u.turnTo = null
  actOn(w, u, o)
  return true
}
