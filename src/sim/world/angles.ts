// Angles in degrees, and the facing from one point to another.

import type { Unit } from './unit'

/** Degrees in [0, 360). */
export const normalizeAngle = (deg: number) => ((deg % 360) + 360) % 360

export const degrees = (rad: number) => ((((rad * 180) / Math.PI) % 360) + 360) % 360

export const radians = (deg: number) => (deg * Math.PI) / 180

/** Into [−180, 180) (FUN_00441070). */
export const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** The facing from the unit to a point, degrees. */
export function angleTo(u: Unit, x: number, y: number): number {
  return degrees(Math.atan2(y - u.y, x - u.x))
}
