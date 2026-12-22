// The SEC under a character or an object: the graph it walks on, its sector, the ground's height
// and kind.

import { containsPoint, locate, type NavMesh, navMeshFor, sectorZ } from '../nav/navMesh'
import type { Sim } from './internals'
import type { Unit } from './unit'

/** Sector types (SEC) the verbs look at: shallow water (diving), snow or sand (camouflage). */
export const SHALLOW_WATER = 1

export const SNOW_OR_SAND = 2

/** The graph the unit walks on: a diver's while it dives, the walkers' otherwise. */
export function meshOf(w: Sim, u: Unit): NavMesh {
  return u.diving ? waterMesh(w) : w.mesh
}

/** The graph a floating object is put on: the water's (the divers' map). */
export function waterMesh(w: Sim): NavMesh {
  w.diveMesh ??= navMeshFor(w.mesh, true)
  return w.diveMesh
}

export function updateSector(w: Sim, u: Unit): void {
  const mesh = meshOf(w, u)
  const current = mesh.sectors[u.sector]
  if (!current || !containsPoint(current.points, u.x, u.y)) {
    // Neighbours first: a step never crosses more than one edge.
    const next = current?.portals.find((p) => containsPoint(mesh.sectors[p.to]!.points, u.x, u.y))
    const found = next ? next.to : locate(mesh, u.x, u.y, u.z)
    if (found >= 0) u.sector = found
  }
  if (u.sector >= 0) u.z = sectorZ(mesh.sectors[u.sector]!, u.x, u.y)
}

/**
 * Water halves the step and the turn (sector types 1 and 3), but not while diving: the motor
 * skips it when its `+0x98` is set (FUN_00442a60, FUN_00442780).
 */
export function slowedByWater(w: Sim, u: Unit): boolean {
  return !u.diving && u.sector >= 0 && w.mesh.sectors[u.sector]!.water
}

/** The point on the ground at (x, y): the height of the sector there, or `z` off the map. */
export function groundPoint(w: Sim, x: number, y: number, z: number): [number, number, number] {
  const sector = w.mesh.sectors[locate(w.mesh, x, y, z)]
  return [x, y, sector ? sectorZ(sector, x, y) : z]
}

/** (x, y) lies in a sector a walker can stand on, within 35 in height of `z` (FUN_00537d70). */
export function standsAt(w: Sim, x: number, y: number, z: number, mesh: NavMesh = w.mesh): boolean {
  const s = mesh.sectors[locate(mesh, x, y, z)]
  return !!s?.walkable && Math.abs(sectorZ(s, x, y) - z) <= 35
}
