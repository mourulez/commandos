// World (POLY, POINT, SEC) → screen pixels (TILE, MAPDIMXY).
// Confirmed approximately: x is unchanged, y is foreshortened by cos 50° plus a small offset that
// makes the BASE polygon match MAPDIMXY. Open: whether z or height shift the projection.

export const PROJECTION_Y_SCALE = Math.cos((50 * Math.PI) / 180) // 0.6428
export const PROJECTION_Y_OFFSET = 7.7

export function worldToScreen(x: number, y: number): [number, number] {
  return [x, y * PROJECTION_Y_SCALE + PROJECTION_Y_OFFSET]
}

/** `TILE` y of -1 is drawn at 0 (checked against the reference render). Other values as they are. */
export function tileScreenY(y: number): number {
  return y === -1 ? 0 : y
}
