// What a soldier sees, tick by tick: the vision's pass (ClassVista01, FUN_005b7440) over the
// elements of the world, and the watcher's reading of each one (ClassAcVigilar, FUN_0053c350).
// The cone it is drawn with is in visionCone.ts; this is the detection, which the brain acts on
// (brain.ts). Pure. See docs/motor/vision.md.

import type { NavMesh } from './nav/navMesh'
import type { ObstacleField } from './nav/obstacles'
import { shotLine, type Vec3 } from './shot'
import type { VisionCone } from './vision'

/**
 * The flags of an element (`bicho+0x228`) the vision and the watcher look at, with the names of
 * the game's debug table (FUN_0055cf80).
 */
export const FL = {
  /** FL_VIS_PISADA: a logical footprint (AcPisada). */
  FOOTPRINT: 0x2,
  /** FL_VIS_ALIADO: a live commando. */
  ALLY: 0x8,
  /** FL_VIS_OBJETO. */
  OBJECT: 0x10,
  /** FL_VIS_ALEMANMUERTO. */
  DEAD_GERMAN: 0x20,
  /** FL_VIS_ALIADOMUERTO. */
  DEAD_ALLY: 0x40,
  /** FL_VIS_SENUELO: a decoy that is on. */
  DECOY: 0x100,
  /** FL_VIS_CASA. */
  HOUSE: 0x200,
  /** FL_VIS_ALEMAN_ATACANDO: a soldier in the states 7 and 0xf of its brain. */
  GERMAN_ATTACKING: 0x400,
  /** FL_OCLUSOR. */
  OCCLUDER: 0x800,
  /** FL_MUERTO: dying or dead. */
  DEAD: 0x1000,
  /** FL_VISTOAUX: seen by a German in this tick. */
  SEEN: 0x2000,
  /** Crouched (`0x10000`). */
  CROUCHED: 0x10000,
  /** Diving (`0x800000`). */
  DIVING: 0x800000,
} as const

/**
 * What a soldier's vision sees (`vista+0x5c`): AcBap's reader (FUN_004da390) keeps `0x480` and
 * sends MSGO_VISTA_SETVIS(`0x480 | 0x37a`): footprints, allies, objects, dead Germans and allies,
 * dogs, decoys, houses and Germans attacking. Not the live Germans that do not attack.
 */
export const VISIBLE_MASK_SOLDIER = 0x7fa

/** The vision keeps at most this many elements a tick (FUN_005b73a0, `+0x8`, count `+0x48`). */
export const MAX_SEEN = 16

/** Crouched, diving or a footprint: seen only within half the range (FUN_005b6480, range² × 0.25). */
const NEAR_ONLY = FL.CROUCHED | FL.DIVING | FL.FOOTPRINT

/** The side of an element (FUN_00559320): 0 neutral, 1 German, 2 allied. */
export type Side = 0 | 1 | 2

/** What the vision looks at of an element. */
export interface SightTarget {
  readonly id: string
  readonly x: number
  readonly y: number
  /** The ground under it. */
  readonly z: number
  /** `+0x54`: its radius, the margin of the cone's edges. */
  readonly radius: number
  /** `bicho+0x58`: the height the line of sight goes to. */
  readonly height: number
  readonly side: Side
  readonly flags: number
}

/** The one who looks: itself and its vehicle are not seen. */
export interface SightViewer {
  readonly id: string
  /** The sector of its eyes: the line of sight starts from it. */
  readonly sector: number
  /** The id of the vehicle it is in (`bicho+0x138`), or null. */
  readonly inside?: string | null
}

/**
 * Whether the vision sees an element, and if not, the first test it fails (FUN_005b73a0):
 * - `mask`: none of its flags is in the vision's mask (`vista+0x5c`);
 * - `range` (FUN_005b6480): its horizontal distance² is not below the range², a quarter of it
 *   (half the range) when it is crouched, diving or a footprint; or it is out of the vertical band
 *   of the vision (`.ALT`, z ± ALT/2 around the eyes, FUN_005b5ed0);
 * - `angle` (FUN_005b6530): it is not within the cone's two edges, with its radius as the margin,
 *   or not ahead of the eyes;
 * - `line` (FUN_005b6620): the line from the eyes to its height runs into the SEC or a CHOQ
 *   trunk: the same trace as a shot (`shotLine`).
 */
export type SightResult = 'ok' | 'mask' | 'range' | 'angle' | 'line'

export function canSee(
  cone: VisionCone,
  viewer: SightViewer,
  target: SightTarget,
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  options: { mask?: number; height?: number } = {},
): SightResult {
  const mask = options.mask ?? VISIBLE_MASK_SOLDIER
  if ((target.flags & mask) === 0) return 'mask'
  const dx = target.x - cone.x
  const dy = target.y - cone.y
  const range2 = cone.range * cone.range * (target.flags & NEAR_ONLY ? 0.25 : 1)
  if (dx * dx + dy * dy >= range2) return 'range'
  const band = options.height
  if (band !== undefined && band > 0) {
    const half = band / 2
    if (target.z + target.height < cone.z - half || target.z > cone.z + half) return 'range'
  }
  if (!withinEdges(cone, dx, dy, target.radius)) return 'angle'
  const from: Vec3 = [cone.x, cone.y, cone.z]
  const to: Vec3 = [target.x, target.y, target.z + target.height]
  return shotLine(mesh, obstacles, from, to, viewer.sector).clear ? 'ok' : 'line'
}

/**
 * FUN_005b6530: ahead of the eyes (the frontal plane gives more than 0) and on the inner side of
 * both edges of the cone, by at least `-radius`. OURS: a cone of 180° or more is the union of the
 * two half-planes (no map gives one).
 */
function withinEdges(cone: VisionCone, dx: number, dy: number, radius: number): boolean {
  const rad = (cone.angle * Math.PI) / 180
  const half = (Math.min(360, cone.aperture) * Math.PI) / 360
  // The normal of each edge, pointing into the cone: the edge's direction turned 90° towards it.
  const left = rad - half
  const right = rad + half
  const inLeft = -Math.sin(left) * dx + Math.cos(left) * dy
  const inRight = Math.sin(right) * dx - Math.cos(right) * dy
  if (cone.aperture >= 180) return inLeft >= -radius || inRight >= -radius
  const ahead = Math.cos(rad) * dx + Math.sin(rad) * dy
  return ahead > 0 && inLeft >= -radius && inRight >= -radius
}

/**
 * The vision's pass of one tick (FUN_005b7440 → FUN_005fe0d0 with FUN_005b73a0): the elements it
 * sees, MAX_SEEN at most, nearest first. Itself and its vehicle are left out. INFERRED: the game
 * keeps the first 16 of its box in the box's order; OURS: by distance. The occluders
 * (FL_OCLUSOR, FUN_0061e300) are not modelled: no element of the two maps is one.
 */
export function sightPass(
  cone: VisionCone,
  viewer: SightViewer,
  targets: readonly SightTarget[],
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  options: { mask?: number; height?: number } = {},
): SightTarget[] {
  const candidates = targets
    .filter((t) => t.id !== viewer.id && t.id !== viewer.inside)
    .map((t) => ({ t, d2: (t.x - cone.x) ** 2 + (t.y - cone.y) ** 2 }))
    .sort((a, b) => a.d2 - b.d2)
  const seen: SightTarget[] = []
  for (const { t } of candidates) {
    if (seen.length >= MAX_SEEN) break
    if (canSee(cone, viewer, t, mesh, obstacles, options) === 'ok') seen.push(t)
  }
  return seen
}

/**
 * What the watcher makes of an element it sees (ClassAcVigilar, FUN_0053c350), by the element's
 * side (FUN_00559320):
 * - 0: a footprint (`footprint`, MSGA_PISADA_VISTA), a house with allies in it (not modelled) or
 *   a decoy (`decoy`, MSGA_SENUELO_VISTO);
 * - 1: a German attacking (`germanAttacking`) or not (`german`); dead, a body the brain looks at
 *   itself in MSGA_VISTA_ELEMENTOVISIBLE (`deadGerman`, FUN_004dd910);
 * - 2: an enemy vehicle (`enemyVehicle`: an object with a cabin, none here) or an enemy (`enemy`,
 *   MSGA_ENEMIGO_VISTO), dead or alive: the brain tells them apart (FUN_004dc370).
 */
export type SightKind =
  'enemy' | 'enemyVehicle' | 'footprint' | 'decoy' | 'german' | 'germanAttacking' | 'deadGerman'

export function classify(target: SightTarget): SightKind | null {
  const { side, flags } = target
  if (side === 0) {
    if (flags & FL.FOOTPRINT) return 'footprint'
    if (flags & FL.DECOY) return 'decoy'
    return null
  }
  if (side === 1) {
    if (flags & FL.DEAD) return 'deadGerman'
    return flags & FL.GERMAN_ATTACKING ? 'germanAttacking' : 'german'
  }
  return 'enemy'
}

/** A unit's sight of the last tick it looked: what it saw, by id, nearest first. */
export interface Sight {
  tick: number
  seen: string[]
}
