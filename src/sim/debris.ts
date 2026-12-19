// The pieces an explosion throws (FUN_00483060: a "PSTExpl" element with ClassAcBoundAround): what
// is left of a house (its VOL polygons' EXTRAINFO, FUN_00483bd0) or of a vehicle (its ANM's
// EXPLOSIONPIECEn, FUN_00483990). Each one flies with its own gravity, bounces on the SEC and,
// for a house's, goes. Pure: the world gives the ground. docs/motor/explosiones.md, "Los escombros".

import { nextRandom } from './footprints'
import type { Sparks, SparksLaunch } from './sparks'
export { DEBRIS_ANIMS, debrisAnim } from '@/formats/debris'
import type { Vec3 } from './explosion'
import type { Point } from './nav/navMesh'

/** A house's pieces (FUN_00500df0 → FUN_00483bd0(centre, anim, 8, 20)): 8 per material, up to 20. */
export const HOUSE_DEBRIS = { pieces: 8, height: 20 } as const
/** The sequence of a vehicle's ANM its first piece looks for (FUN_00483990). */
export const VEHICLE_PIECE = 'EXPLOSIONPIECE'
/** Ticks a piece that goes lives at most (ClassAcBoundAround `+0x48`, 300). */
export const DEBRIS_LIFE = 300
/** Its volume (FUN_00483060): a cylinder 20 round, 10 high. */
export const DEBRIS_RADIUS = 20
export const DEBRIS_HEIGHT = 10
/**
 * The volume it is drawn in order with (FUN_00558d40(0, 20) → FUN_00582030: its graph's
 * ClassVolumen `+0xc`, `+8`): a flat circle 20 round.
 */
export const DEBRIS_SORT = { radius: 20, height: 0 } as const
/** On a bounce it keeps this much of its speed across, and this much of it up, turned. */
const KEEP_ACROSS = 0.8
const KEEP_UP = -0.4
/** A bounce leaving it slower than this up, or past this many bounces (one that goes), stops it. */
const STOP_SPEED = 1
const MAX_BOUNCES = 5
/** Pushed back from a wall it runs into, this far from its edge (`0x6ddfb4`). */
const WALL_GAP = 0.1

const f = Math.fround

/** A piece flying, or left on the ground. */
export interface Debris {
  readonly id: string
  readonly anim: string
  readonly sequence: string
  x: number
  y: number
  z: number
  prevX: number
  prevY: number
  prevZ: number
  /** Its speed (`+0x28`…`+0x30`) and its gravity (`+0x3c`; nothing across, `+0x34`, `+0x38`). */
  vx: number
  vy: number
  vz: number
  readonly gravity: number
  /**
   * It goes when it stops, after 300 ticks or after more than 5 bounces (`+0x40`: a house's);
   * otherwise it stays where it stops (a vehicle's).
   */
  readonly fleeting: boolean
  /** Ticks left before it goes (`+0x48`), if it is fleeting. */
  life: number
  /** Bounces so far (`+0x44`). */
  bounces: number
  /** The SEC sector it is in (`bicho+0xe4`), or −1. */
  sector: number
  /** Its action still runs (`+0x24` is 2): it moves. */
  moving: boolean
  /** It has gone (MSG_DESTRUIR). */
  gone: boolean
  /** Never used: the frame of its one-frame sequence. */
  readonly frame: 0
  readonly angle: 0
  readonly height: number
  /** Its sparks (a vehicle's), while there are any. */
  sparks: Sparks | null
  /**
   * It goes into the draw order after everything else (bit 1 of its ClassVolumen's `+4`, as the
   * map's `*EXP1`; FUN_00622c50 → FUN_006220a0): a house's.
   */
  readonly late: boolean
}

/** A piece as it is thrown. */
export interface DebrisLaunch {
  anim: string
  sequence: string
  at: Vec3
  speed: Vec3
  gravity: number
  fleeting: boolean
  /** A vehicle's piece throws sparks (`.CHISPAS`). */
  sparks?: SparksLaunch
  /** It is sorted after everything else (FUN_00483060's sixth argument, 0: a house's). */
  late: boolean
}

/**
 * FUN_00483060's random numbers for a piece: its sequence's speed (`rand % 100`, unused here: the
 * debris sequences have one frame) and its gravity, `(rand % 1000) · 0.001 − 1.5`.
 */
function gravityOf(seed: number): [number, number] {
  const [, s] = nextRandom(seed)
  const [r, next] = nextRandom(s)
  return [f(f((r % 1000) * 0.001) - 1.5), next]
}

/**
 * A house's pieces of one material (FUN_00483bd0): `pieces` of them, with the ANM's sequences in
 * turn (`sequences`, in its order), each `rand % 40 − 20` across and `rand % 40` up from `at`,
 * thrown at `rand % 10 − 5` across and `rand % (height >> 1) + 10` up. They go
 * (FUN_00483060(…, 0, 0, 1)). None if `height >> 1` is 0 or the ANM has no sequence.
 */
export function houseDebris(
  seed: number,
  at: Vec3,
  anim: string,
  sequences: readonly string[],
  pieces: number,
  height: number,
): [DebrisLaunch[], number] {
  const up = height >> 1
  if (up === 0 || sequences.length === 0) return [[], seed]
  const out: DebrisLaunch[] = []
  let s = seed
  let r: number
  let next = 0
  for (let i = 0; i < pieces; i++) {
    const sequence = sequences[next]!
    next = (next + 1) % sequences.length
    const roll = () => {
      ;[r, s] = nextRandom(s)
      return r
    }
    const x = at[0] + ((roll() % 40) - 20)
    const y = at[1] + ((roll() % 40) - 20)
    const z = at[2] + (roll() % 40)
    const speed: Vec3 = [(roll() % 10) - 5, (roll() % 10) - 5, (roll() % up) + 10]
    let gravity: number
    ;[gravity, s] = gravityOf(s)
    out.push({ anim, sequence, at: [x, y, z], speed, gravity, fleeting: true, late: true })
  }
  return [out, s]
}

/**
 * A vehicle's pieces (FUN_00483990): none unless its ANM has EXPLOSIONPIECE1; then `pieces` of
 * EXPLOSIONPIECE2, 3… and back to 1 after the last one there is, each `rand % 20 − 10` across and
 * `rand % 20` up from `at`, thrown as a house's. They stay (FUN_00483060(…, 1, 1, 0)) and throw
 * sparks: `.ANGRAND` `rand % 60 + 10` and `.GRAV` `rand % 400 / 1000 + 0.2`.
 */
export function vehicleDebris(
  seed: number,
  at: Vec3,
  anim: string,
  has: (sequence: string) => boolean,
  pieces: number,
  height: number,
): [DebrisLaunch[], number] {
  const up = height >> 1
  if (up === 0 || !has(`${VEHICLE_PIECE}1`)) return [[], seed]
  const out: DebrisLaunch[] = []
  let s = seed
  let r: number
  let n = 1
  for (let i = 0; i < pieces; i++) {
    n++
    let sequence = `${VEHICLE_PIECE}${n}`
    if (!has(sequence)) {
      n = 1
      sequence = `${VEHICLE_PIECE}1`
    }
    const roll = () => {
      ;[r, s] = nextRandom(s)
      return r
    }
    const x = at[0] + ((roll() % 20) - 10)
    const y = at[1] + ((roll() % 20) - 10)
    const z = at[2] + (roll() % 20)
    const speed: Vec3 = [(roll() % 10) - 5, (roll() % 10) - 5, (roll() % up) + 10]
    let gravity: number
    ;[gravity, s] = gravityOf(s)
    const angleRand = (roll() % 60) + 10
    const sparkGravity = (roll() % 400) / 1000 + 0.2
    out.push({
      anim,
      sequence,
      at: [x, y, z],
      speed,
      gravity,
      fleeting: false,
      sparks: { angleRand, gravity: sparkGravity },
      late: false,
    })
  }
  return [out, s]
}

/** A piece thrown, in the sector found under it (FUN_00612b50; −1 if none), with its sparks. */
export function createDebris(
  id: string,
  launch: DebrisLaunch,
  sector: number,
  sparks: Sparks | null = null,
): Debris {
  const [x, y, z] = launch.at
  return {
    id,
    anim: launch.anim,
    sequence: launch.sequence,
    x,
    y,
    z,
    prevX: x,
    prevY: y,
    prevZ: z,
    vx: launch.speed[0],
    vy: launch.speed[1],
    vz: launch.speed[2],
    gravity: launch.gravity,
    fleeting: launch.fleeting,
    life: DEBRIS_LIFE,
    bounces: 0,
    sector,
    moving: true,
    gone: false,
    frame: 0,
    angle: 0,
    height: DEBRIS_HEIGHT,
    sparks,
    late: launch.late,
  }
}

/** A sector edge as the game keeps it: its first vertex and its normal into the sector. */
export interface DebrisEdge {
  from: Point
  normal: Point
}

/** What a piece asks of the SEC. */
export interface DebrisGround {
  /** Whether (x, y) is inside the sector (FUN_00610870). */
  inside(sector: number, x: number, y: number): boolean
  /** The sector under (x, y), or −1 (FUN_00612b50). */
  locate(x: number, y: number, z: number): number
  /** The height of the sector's plane at (x, y). */
  floor(sector: number, x: number, y: number): number
  /** Water (types 1 and 3): a piece that falls in it goes. */
  water(sector: number): boolean
  edges(sector: number): readonly DebrisEdge[]
}

/** Degrees of a vector, 0 to 360 (FUN_0041efc0). */
function angleOf(x: number, y: number): number {
  if (x === 0) return y > 0 ? 90 : 270
  const a = (Math.atan(y / x) * 180) / Math.PI
  if (a < 0) return x > 0 ? a + 360 : a + 180
  return x > 0 ? a : a + 180
}

/** An angle in degrees brought into [0, 360) (FUN_004e5750). */
function wrapDegrees(a: number): number {
  if (a >= 0 && a < 360) return a
  const whole = Math.trunc(a)
  return (whole % 360) + (a - whole)
}

/**
 * A piece that ends up under the floor of the sector it moved into (a wall, a step up): the edge
 * of that sector the game takes (the last one less far inside than its first one, or the first),
 * the piece put 0.1 from it on its side, and its speed across turned by the edge's normal
 * (FUN_004e5da0).
 */
function offWall(d: Debris, ground: DebrisGround, p: [number, number, number]): number {
  const edges = ground.edges(d.sector)
  if (edges.length === 0) return d.sector
  const inward = (e: DebrisEdge) =>
    e.normal[0] * (p[0] - e.from[0]) + e.normal[1] * (p[1] - e.from[1])
  // The comparison is always with the first edge's distance (OBSERVED).
  const first = inward(edges[0]!)
  let edge = edges[0]!
  for (let i = 1; i < edges.length; i++) if (inward(edges[i]!) < first) edge = edges[i]!
  // FUN_00428b40: the point of the edge's line closest to the piece.
  const [nx, ny] = edge.normal
  const t = (p[0] - edge.from[0]) * ny - (p[1] - edge.from[1]) * nx
  const qx = t * ny + edge.from[0]
  const qy = edge.from[1] - nx * t
  const away = (angleOf(p[0] - qx, p[1] - qy) * Math.PI) / 180
  p[0] = qx + Math.cos(away) * WALL_GAP
  p[1] = qy + Math.sin(away) * WALL_GAP
  const sector = ground.locate(p[0], p[1], p[2])
  if (sector < 0) return sector
  // Its speed across, as long, at minus its angle from the normal's.
  const turn = -wrapDegrees(angleOf(d.vx, d.vy) - angleOf(nx, ny))
  const speed = Math.hypot(d.vx, d.vy)
  d.vx = Math.cos((turn * Math.PI) / 180) * speed
  d.vy = Math.sin((turn * Math.PI) / 180) * speed
  return sector
}

/** The piece stops (method `+0x4c`); a fleeting one goes (MSG_DESTRUIR). */
function stop(d: Debris): void {
  d.moving = false
  if (d.fleeting) d.gone = true
}

/**
 * ClassAcBoundAround's tick (FUN_004e5da0): the speed takes the gravity and the piece moves by
 * it; in another sector (none: it goes) under its floor, off the wall; falling below the floor,
 * it bounces: on water it goes, otherwise it keeps 0.8 of its speed across and −0.4 of it up,
 * and it stops on the floor if that is under 1 or, a fleeting one, past 5 bounces.
 */
export function stepDebris(d: Debris, ground: DebrisGround): void {
  if (!d.moving || d.gone) return
  if (d.vx === 0 && d.vy === 0 && d.vz === 0) return stop(d)
  if (d.fleeting && --d.life === 0) return stop(d)
  if (d.sector < 0) return stop(d)
  d.vz += d.gravity
  const p: [number, number, number] = [d.x + d.vx, d.y + d.vy, d.z + d.vz]
  if (!ground.inside(d.sector, p[0], p[1])) {
    d.sector = ground.locate(p[0], p[1], p[2])
    if (d.sector < 0) {
      d.moving = false
      d.gone = true
      return
    }
    if (p[2] < ground.floor(d.sector, p[0], p[1])) {
      d.sector = offWall(d, ground, p)
      if (d.sector < 0) {
        d.moving = false
        d.gone = true
        return
      }
    }
  }
  const floor = ground.floor(d.sector, p[0], p[1])
  if (d.vz < 0 && p[2] < floor) {
    d.bounces++
    d.vx *= KEEP_ACROSS
    d.vy *= KEEP_ACROSS
    d.vz *= KEEP_UP
    if (ground.water(d.sector)) {
      d.moving = false
      d.gone = true
      return
    }
    p[2] = floor
    if (d.vz < STOP_SPEED || (d.fleeting && d.bounces > MAX_BOUNCES)) {
      d.vx = 0
      d.vy = 0
      d.vz = 0
      stop(d)
    }
  }
  d.x = p[0]
  d.y = p[1]
  d.z = p[2]
}
