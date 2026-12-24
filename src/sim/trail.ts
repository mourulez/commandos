// The logical footprints the commandos leave in the snow, which the soldiers can see: AcDejarRastro
// (vtable 0x6ecd08) leaves one now and then, an element with AcPisada (0x6ee6f0) that lives 500
// ticks. Not the visible marks (footprints.ts): those are AcPisar's. Pure. See docs/motor/pisadas.md.

/** AcPisada's life (FUN_0051f180): 500 ticks. */
export const TRAIL_LIFE = 500
/** A footprint once the commando is farther than 80 from the last one (`d² > 6400`)… */
const TRAIL_SPACING2 = 6400
/** …or farther than 40 (`d² > 1600`) having turned more than 10° (FUN_004fbc80). */
const TRAIL_TURN_SPACING2 = 1600
const TRAIL_TURN = 10
/** Only on snow (`*bicho+0xe4` = 2). */
const SNOW = 2
/** The footprint's collision volume (FUN_004fb8a0): radius and height 2. */
export const TRAIL_SIZE = 2

/** A logical footprint (AcPisada's fields, `+0x28..+0x38`). */
export interface TrailPrint {
  readonly id: string
  readonly owner: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly sector: number
  /** The owner's facing when it left it. */
  readonly angle: number
  /** Its number among the owner's. */
  readonly n: number
  /** Ticks it has left. */
  life: number
}

/** AcDejarRastro: where and how it left its last footprint, and how many. */
export interface TrailWalker {
  lastX: number
  lastY: number
  lastZ: number
  lastAngle: number
  count: number
}

/** OURS: the first footprint is measured from where the commando starts. */
export function createTrailWalker(u: { x: number; y: number; z: number; angle: number }) {
  return { lastX: u.x, lastY: u.y, lastZ: u.z, lastAngle: u.angle, count: 0 }
}

/**
 * AcDejarRastro's tick (FUN_004fbc80): on snow, moved since the last one, and either farther
 * than 80 or farther than 40 having turned more than 10° (the direction of the move against the
 * facing it left the last one with, unwrapped as the game does), a new footprint (FUN_004fb8a0).
 * Returns it, or null. Not in a vehicle, nor detained (`leaveTrails`).
 */
export function leaveTrail(
  walker: TrailWalker,
  u: { id: string; name: string; x: number; y: number; z: number; angle: number; sector: number },
  sectorType: number | undefined,
): TrailPrint | null {
  if (sectorType !== SNOW) return null
  if (u.x === walker.lastX && u.y === walker.lastY && u.z === walker.lastZ) return null
  const dx = u.x - walker.lastX
  const dy = u.y - walker.lastY
  const d2 = dx * dx + dy * dy
  const heading = ((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360
  const turned = Math.abs(heading - walker.lastAngle) > TRAIL_TURN
  if (!(d2 > TRAIL_SPACING2 || (turned && d2 > TRAIL_TURN_SPACING2))) return null
  walker.lastAngle = u.angle
  walker.lastX = u.x
  walker.lastY = u.y
  walker.lastZ = u.z
  walker.count++
  return {
    id: `${u.name.slice(0, 27)}${String(walker.count).padStart(4, '0')}`,
    owner: u.id,
    x: u.x,
    y: u.y,
    z: u.z,
    sector: u.sector,
    angle: u.angle,
    n: walker.count,
    life: TRAIL_LIFE,
  }
}

/**
 * AcPisada's tick (FUN_0051f000): its life goes down while it has some; then it goes. Removes the
 * ones over from `prints`.
 */
export function ageTrail(prints: TrailPrint[]): void {
  for (let i = prints.length - 1; i >= 0; i--) {
    const p = prints[i]!
    if (p.life >= 1) p.life--
    else prints.splice(i, 1)
  }
}
