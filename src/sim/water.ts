// The animated sea's clock (`.WATER`), as the game's tick FUN_005ff190 advances it. The texture
// itself is redrawn from this state by the engine (docs/motor/agua.md).

/** What the MIS gives (`MissionWater` without the texture name). */
export interface WaterParams {
  /** Drift, map pixels per tick. */
  velInc: number
  /** Direction of the drift, degrees. */
  angInc: number
  /** Ripple phase advance per tick. */
  sinInc: number
}

/** The water object (0x20 bytes at `world+0x1444`). The game keeps the floats as `float`. */
export interface WaterState extends WaterParams {
  /** Accumulated drift (`+0x10`, `+0x14`). */
  driftX: number
  driftY: number
  /** Ripple phase (`+0x1c`, an int: only its low byte is used). */
  phase: number
}

/** Degrees to radians, the double the game multiplies by (0x6dd478). */
const DEG_TO_RAD = 0.017453292519943295

export function createWater(params: WaterParams): WaterState {
  return {
    velInc: Math.fround(params.velInc),
    angInc: Math.fround(params.angInc),
    sinInc: params.sinInc | 0,
    driftX: 0,
    driftY: 0,
    phase: 0,
  }
}

/**
 * One tick (FUN_005ff190). The game frame calls it after aging the snow marks, and only when not
 * paused (0x59bb9c, under the same check as FUN_00578e40).
 */
export function stepWater(water: WaterState): void {
  const angle = water.angInc * DEG_TO_RAD
  water.driftX = Math.fround(water.driftX + Math.fround(Math.cos(angle) * water.velInc))
  water.driftY = Math.fround(water.driftY + Math.fround(Math.sin(angle) * water.velInc))
  water.phase = (water.phase + water.sinInc) | 0
}

/** The drift as the game passes it to the texture: truncated towards zero (`_ftol`, cvttsd2si). */
export function waterDrift(water: WaterState): { x: number; y: number } {
  return { x: Math.trunc(water.driftX), y: Math.trunc(water.driftY) }
}
