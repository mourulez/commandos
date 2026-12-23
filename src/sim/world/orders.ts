// The orders (`World.command`, `World.order`): what each one starts, and who takes a tap on the
// map.

import type { VerbTarget } from '../verbAction'
import type { VerbId } from '../verbs'
import { gotoClaim, say } from './actions'
import type { Sim } from './internals'
import { setCrouched } from './poses'
import { aboardOrder } from './vehicles/boarding'
import { driveOrder } from './vehicles/driving'
import { BARREL } from './verbs/barrel'
import { endClimb, startClimbing, turnClimbTo } from './verbs/climbing'
import { GRAPPLE } from './verbs/grapple'
import { KNIFE } from './verbs/knife'
import { dropMedkit } from './verbs/medkit'
import { cancellable, cancelVerb, startVerb, takeOver } from './verbs/running'
import { startUse } from './verbs/use'
import { gotoOrder } from './walking/gotoMotor'
import { endOrder } from './walking/motor'
import { walkTo } from './walking/route'

export type Command =
  | {
      type: 'moveTo'
      unit: string
      x: number
      y: number
      run: boolean
      /** Walking speed for this order (u/tick), instead of WALK_SPEED: a patrol's leg speed. */
      speed?: number
      /**
       * Straight to the point, with no A* and no route follower (MSGO_MOTOR_GOTO, as AcpAndar
       * and acPatrulla send it): only the soldiers' motor and the physics.
       */
      direct?: boolean
      /**
       * The point's sector, as the interface found it under the tap (the game sends it with the
       * click, MSGA_ACTUASOBREPUNTO's `[9]`): the top of a wall, not the ground under it. Without
       * it, the sector there nearest the walker's height.
       */
      sector?: number
    }
  | { type: 'crouch'; unit: string; crouched: boolean }
  | { type: 'stop'; unit: string }
  /** Stand and turn to `angle` (MSGO_MOTOR_SETANG): at most MAX_TURN_PER_TICK a tick. */
  | { type: 'face'; unit: string; angle: number }
  /** A commando's verb: an immediate one, or one armed and aimed at `target`. */
  | { type: 'verb'; unit: string; verb: VerbId; target?: VerbTarget | null }
  /**
   * A plain tap on an element the commando can use (`World.canUse`): auUsar goes to it and acts
   * on it (FUN_005de4d0). The barrel, for the green beret: he picks it up; a vehicle or a house
   * (`object` is then the house's id): he gets in.
   */
  | { type: 'use'; unit: string; object: string }
  /**
   * A tap on a wall's face (`World.wallAt`): AuEscalar goes to climb it (MSGA_ESCALAMURO,
   * FUN_005de580). `face` is the index of the face; (x, y, z), the point the tap found on it.
   */
  | { type: 'climb'; unit: string; face: number; x: number; y: number; z: number }
  /**
   * A tap on the map while the commando climbs (`World.climbing`): AuEscalar's
   * (MSGA_ACTUASOBREPUNTO in its state 4, FUN_00429260), which sends him up or down from where he
   * is by whether he is above `my`, the tap's map pixel, on the screen.
   */
  | { type: 'climbTurn'; unit: string; my: number }

export function apply(w: Sim, command: Command): void {
  const u = w.unit(command.unit)
  // The dead take no orders (acMuerte has the motor, with nothing to do with it).
  if (!u || u.death) return
  if (u.aboard && command.type !== 'verb') {
    aboardOrder(w, u, u.aboard, command)
    return
  }
  // In a house it does nothing but its patrol (which takes it out), and a commando nothing but
  // its verbs: the one that takes it out (CASA) is all its stack shows.
  if (u.house && command.type !== 'verb') return
  if (command.type === 'verb') {
    startVerb(w, u, command.verb, command.target ?? null)
    return
  }
  if (command.type === 'use') {
    startUse(w, u, command.object)
    return
  }
  if (command.type === 'climb') {
    startClimbing(w, u, command)
    return
  }
  if (command.type === 'climbTurn') {
    if (u.climb?.state === 4) turnClimbTo(w, u, u.climb, command.my)
    return
  }
  const turnTo = u.turnTo
  u.turnTo = null
  if (u.vehicle) {
    driveOrder(u, u.vehicle, command)
    return
  }
  if (command.type === 'stop') {
    endOrder(u)
  } else if (command.type === 'face') {
    endOrder(u)
    u.turnTo = ((command.angle % 360) + 360) % 360
  } else if (command.type === 'crouch') {
    setCrouched(u, command.crouched)
  } else if (command.direct) {
    gotoOrder(u, command.x, command.y, command.run, command.speed, turnTo)
  } else {
    if (u.sector < 0) return
    // Climbing, a tap is AuEscalar's (`climbTurn`): it does not walk.
    if (u.climb && u.climb.state === 4) return
    // On its way to the wall, the game swallows the tap (and the right button calls the climb
    // off, saying NM). OURS: with no right button, the tap calls it off and the commando walks.
    if (u.climb && u.climb.state !== 0) endClimb(w, u, u.climb, 'NM')
    // Lifting or carrying the barrel, the tap is AuCogeBarril's (its method 4, FUN_00423fa0,
    // takes MSGA_ACTUASOBREPUNTO): it walks there with it, saying MV (method 24), always walking
    // (it passes the point's sector where a run would go: the double tap walks too). Taking or
    // carrying a body, AuGarfio's (FUN_00429e40), which does not run with it either (OURS: nor
    // in the tick before it has it).
    if (
      (u.barrel && u.barrel.state !== BARREL.idle) ||
      (u.grapple && u.grapple.state !== GRAPPLE.idle)
    ) {
      say(w, u, 'MV')
      walkTo(w, u, command.x, command.y, false, undefined, command.sector)
      return
    }
    // auUsar on its way: the tap stops it and the commando walks (INFERRED: the interface
    // cancels its pseudo-verb, FUN_005e0570 state 4).
    if (u.use) takeOver(w, u)
    // While a verb runs, the interface gives the tap to its action (FUN_005e0570: the running
    // verb's action takes MSGA_ACTUASOBREPUNTO). Only the dive walks with it (FUN_004222a0, its
    // "ir a"); the others ignore it: a camouflaged commando stays where it is.
    // The hand walking to its object is cancelled, and the commando walks (OURS: what its
    // method 4 does with the tap has not been read). So is the knife going for its soldier
    // (OURS: ClassAUAcuchillar walks to the point with the knife out, state 2); stabbing (state
    // 5), it ignores the tap.
    if (u.kit?.running === 'MANO') cancelVerb(w, u)
    // The first-aid kit walks with it too (ClassAUBotiquin, state 2).
    if (u.kit?.running === 'BOTIQUIN') dropMedkit(u)
    if (u.kit?.running === 'CUCHILLO' && u.verb?.state !== KNIFE.stab) cancelVerb(w, u)
    // ClassAUManejaItem and AuManejaBomba cannot be cancelled (nor AuManejaCepo turning to its
    // trap): while they run the tap does nothing (OURS: also when the hand started them, outside
    // the interface).
    if (u.verb && u.verb.phase !== 'end' && !cancellable(u, u.verb)) return
    const running = u.verb?.phase === 'end' ? null : (u.kit?.running ?? null)
    if (running !== null && running !== 'TRAJEBUZO') return
    // The dive's MSGA_ACTUASOBREPUNTO forgets the raft it was going to (`+0x16c`, `+0x19c`).
    if (running === 'TRAJEBUZO' && u.verb) u.verb.object = null
    // A commando walks with its auGoto (ASSUMPTION: dropped if a higher action has the motor).
    if (u.arbiter && running === null && !u.arbiter.claim(gotoClaim(u))) {
      u.arbiter.release(gotoClaim(u))
      return
    }
    // FUN_0041e7d0 (method 24 of the walking actions, the dive's too) says MV, not when running.
    if (u.kit && !command.run) say(w, u, 'MV')
    walkTo(w, u, command.x, command.y, command.run, command.speed, command.sector)
  }
}
