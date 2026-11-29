// World (POLY, POINT, SEC) → screen pixels (TILE, MAPDIMXY).
// Confirmed approximately: x is unchanged, y is foreshortened by cos 50° plus a small offset that
// makes the BASE polygon match MAPDIMXY. Height lifts a point by sin 50° per unit: observed in
// the game's particles, inferred for characters (docs/motor/ejecutable-gameplay.md, §5).

export const PROJECTION_Y_SCALE = Math.cos((50 * Math.PI) / 180) // 0.6428
export const PROJECTION_Z_SCALE = Math.sin((50 * Math.PI) / 180) // 0.7660
export const PROJECTION_Y_OFFSET = 7.7

export function worldToScreen(x: number, y: number, z = 0): [number, number] {
  return [x, y * PROJECTION_Y_SCALE - z * PROJECTION_Z_SCALE + PROJECTION_Y_OFFSET]
}

/** Back from a map pixel to the world, at height `z`. */
export function screenToWorld(sx: number, sy: number, z = 0): [number, number] {
  return [sx, (sy - PROJECTION_Y_OFFSET + z * PROJECTION_Z_SCALE) / PROJECTION_Y_SCALE]
}

/** `TILE` y of -1 is drawn at 0 (checked against the reference render). Other values as they are. */
export function tileScreenY(y: number): number {
  return y === -1 ? 0 : y
}
