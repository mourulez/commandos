// The motor of the characters that walk: what it asks for each tick, how fast, and the end of an
// order.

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
