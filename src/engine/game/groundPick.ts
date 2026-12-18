// Where a tap lands on the ground: the surface of the SEC drawn under the finger. Pure maths.
//
// A map pixel is a line in the world (the projection drops a unit of height as sin 50° of the
// screen's y), and it meets the plane of every sector it crosses: the ground behind a wall, the
// top of the wall in front of it; and the vertical faces where the ground steps up from one
// sector to the next, the front of the wall. What is drawn there is what the line meets nearest
// to the camera, which is the highest. The game finds the point and its sector under the cursor
// too (FUN_0061c610 sends them with the click, the sector in the message's `[9]`,
// docs/motor/navegacion.md), but how it finds them has not been read: this is OURS.

import { containsPoint, locate, sectorZ, type NavMesh } from '@/sim/nav/navMesh'
import {
  PROJECTION_Y_OFFSET,
  PROJECTION_Y_SCALE,
  PROJECTION_Z_SCALE,
  screenToWorld,
} from '../map/projection'

/** The point of the world under a map pixel, on the plane of `sector`. */
export interface GroundPick {
  x: number
  y: number
  z: number
  /** Index in `mesh.sectors`, or -1 where the tap found no sector. */
  sector: number
}

/** A step lower than this is no face: the ground goes on. */
const MIN_STEP = 0.5

/**
 * The surface of the SEC drawn at map pixel (`mx`, `my`), or null if the pixel's line meets none.
 * Of the sectors whose plane it meets inside them and the faces where the ground steps up, the
 * highest. On a face, what it gives is the foot of the step: the point of the edge under the
 * line, on the lower sector.
 */
export function surfaceAt(mesh: NavMesh, mx: number, my: number): GroundPick | null {
  let best: GroundPick | null = null
  // The height the line is at, where it meets the hit: the highest hit is the one drawn.
  let bestZ = -Infinity
  const sy = my - PROJECTION_Y_OFFSET
  for (const s of mesh.sectors) {
    const { bounds: b } = s
    if (mx < b.x0 || mx > b.x1) continue
    // y·cos = sy + z·sin with z = kx·x + ky·y + bz.
    const across = PROJECTION_Y_SCALE - PROJECTION_Z_SCALE * s.ky
    if (across > 0) {
      const y = (sy + PROJECTION_Z_SCALE * (s.kx * mx + s.bz)) / across
      if (y >= b.y0 && y <= b.y1 && containsPoint(s.points, mx, y)) {
        const z = sectorZ(s, mx, y)
        if (z > bestZ) {
          bestZ = z
          best = { x: mx, y, z, sector: s.index }
        }
      }
    }
    // The faces that rise from this sector to a higher neighbour.
    const n = s.points.length
    for (let i = 0; i < n; i++) {
      const up = mesh.sectors[s.neighbours[i] ?? -1]
      if (!up) continue
      const [px, py] = s.points[i]!
      const [qx, qy] = s.points[(i + 1) % n]!
      if (px === qx || mx < Math.min(px, qx) || mx > Math.max(px, qx)) continue
      const y = py + ((mx - px) / (qx - px)) * (qy - py)
      const low = sectorZ(s, mx, y)
      const high = sectorZ(up, mx, y)
      if (high - low <= MIN_STEP) continue
      const z = (y * PROJECTION_Y_SCALE - sy) / PROJECTION_Z_SCALE
      if (z <= low || z >= high || z <= bestZ) continue
      bestZ = z
      best = { x: mx, y, z: low, sector: s.index }
    }
  }
  return best
}

/**
 * The point a tap on the map gives a walking order, and its sector: the surface drawn there
 * (`surfaceAt`) when a character can stand on it. Elsewhere (a roof, outside the SEC), as before:
 * first on the ground (z = 0), then once more at the height of the sector found there, with no
 * sector of its own (the world finds it at the walker's height).
 */
export function groundPick(mesh: NavMesh, mx: number, my: number): GroundPick {
  const surface = surfaceAt(mesh, mx, my)
  if (surface && mesh.sectors[surface.sector]!.walkable) return surface
  let [x, y] = screenToWorld(mx, my)
  const found = locate(mesh, x, y)
  const z = found >= 0 ? sectorZ(mesh.sectors[found]!, x, y) : 0
  if (z !== 0) [x, y] = screenToWorld(mx, my, z)
  return { x, y, z, sector: -1 }
}
