// Footprints in the snow: the visible marks a character leaves (AcPisar, person mode) and the
// ring buffers that hold them (the GESTORMAPDRAW manager). See docs/motor/pisadas.md.
// Pure: the caller gives the projection to map pixels.

import { containsPoint, sectorZ, type NavMesh, type NavSector, type Point } from './nav/navMesh'

/** Ticks a mark lives (FUN_00578810 stores 500). */
export const FOOTPRINT_LIFE = 500
/** A mark with at least this life is fresh: 50 % dark instead of 75 % (FUN_0057b2a0, `< 0xfb`). */
export const FOOTPRINT_FRESH_LIFE = 251
/** A new mark once the unit is this far (XY) from the last one (FUN_0051f630, 5.0 at 0x6de5f0). */
export const FOOTPRINT_SPACING = 5
/** Marks in total when the MIS has no `.GESTORMAPDRAW [ .NPISADAS ]` (FUN_0057c6a0). */
export const DEFAULT_FOOTPRINT_CAPACITY = 5000
/** At most this many BASE polygons get a pool (FUN_0057bee0). */
export const MAX_FOOTPRINT_BASES = 10
/** Only snow (or sand) sectors take marks: the SEC loader links just these to a BASE (0x61485d). */
export const SNOW_SECTOR_TYPE = 2
/** Sideways offset of each foot, in map pixels, before the random jitter (±3.0 in FUN_0051f630). */
const FOOT_OFFSET = 3
/** No mark when the unit is this much above its sector's plane (FUN_00520410, 2.0 at 0x6de010). */
const ON_GROUND_MARGIN = 2

/**
 * One BASE polygon's marks, a ring buffer of `capacity` slots. Drawn and aged: `[tail, head)`.
 * The newest slot (`head`) is neither drawn nor aged until the next mark comes, and when a mark
 * runs out `tail` moves onto it, so it stays drawn until the next one runs out: as the game does.
 */
export class FootprintPool {
  /** Map pixels. */
  readonly x: Int32Array
  readonly y: Int32Array
  /** 0–3 (4 when the angle folds to exactly 180°: the game has no pattern for it). */
  readonly dir: Int32Array
  readonly life: Int32Array
  tail = 0
  head = 0
  /** Bumped whenever what is drawn changes: a new mark, one turning old, `tail` moving. */
  version = 0

  constructor(readonly capacity: number) {
    this.x = new Int32Array(capacity)
    this.y = new Int32Array(capacity)
    // The game leaves the slots' direction and life uninitialised. ASSUMPTION: an empty slot is
    // never drawn (direction out of range) and never runs out (life already ≤ 0).
    this.dir = new Int32Array(capacity).fill(-1)
    this.life = new Int32Array(capacity)
  }

  /** FUN_00578810: the oldest mark gives way when the buffer is full. */
  push(x: number, y: number, dir: number): void {
    const cap = this.capacity
    if (cap === 0) return
    this.head = (this.head + 1) % cap
    if (this.head === this.tail) this.tail = (this.tail + 1) % cap
    this.x[this.head] = x
    this.y[this.head] = y
    this.dir[this.head] = dir
    this.life[this.head] = FOOTPRINT_LIFE
    this.version++
  }

  /** FUN_00578890, once per tick. */
  tick(): void {
    const cap = this.capacity
    for (let i = this.tail; i !== this.head; i = (i + 1) % cap) {
      const life = --this.life[i]!
      if (life === FOOTPRINT_FRESH_LIFE - 1) this.version++
      if (life === 0) {
        this.tail = (this.tail + 1) % cap
        this.version++
      }
    }
  }

  /** The marks the game draws, oldest first. */
  forEachDrawn(fn: (x: number, y: number, dir: number, life: number) => void): void {
    const cap = this.capacity
    for (let i = this.tail; i !== this.head; i = (i + 1) % cap) {
      fn(this.x[i]!, this.y[i]!, this.dir[i]!, this.life[i]!)
    }
  }

  get drawnCount(): number {
    return (this.head - this.tail + this.capacity) % (this.capacity || 1)
  }
}

/** Seed of a character's random numbers, from its name (FUN_005c08f0). */
export function footprintSeed(name: string): number {
  let s = 0x12345678
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i) & 0xff
    const c = code > 127 ? code - 256 : code // `movsx`: a signed char
    s = ((((s << 8) + c) | 0) ^ 0x12345678) >>> 0
  }
  return s
}

/** MSVC's `rand` on its own state (FUN_005c0930): returns the value and the next state. */
export function nextRandom(state: number): [value: number, state: number] {
  const s = (Math.imul(state, 0x343fd) + 0x269ec3) >>> 0
  return [(s >>> 16) & 0x7fff, s]
}

/**
 * Pattern of a mark from the unit's angle (degrees, 0 east, clockwise): 4 orientations folded to
 * 180°, a mark and its reverse look the same (FUN_0051f630).
 */
export function footprintDir(angle: number): number {
  let a = angle + 22.5
  if (a > 360) a -= 360
  else if (a > 180) a -= 180
  return Math.trunc(a / 45)
}

/**
 * Sideways offset of the foot, in map pixels: ±3 by the step's parity plus a jitter of −1…+2,
 * across the facing. Truncated towards 0, as `__ftol2` does.
 */
export function footOffset(angle: number, steps: number, random: number): [number, number] {
  const r = ((steps & 1) !== 0 ? -FOOT_OFFSET : FOOT_OFFSET) + ((random & 3) - 1)
  const t = ((angle + 90) * Math.PI) / 180
  return [(Math.cos(t) * r) | 0, (Math.sin(t) * r) | 0]
}

/** A character's AcPisar state in person mode. */
export interface FootprintWalker {
  /** Where the last mark was left. The game starts at 0, 0, 0. */
  lastX: number
  lastY: number
  lastZ: number
  /** Marks left; its parity picks the foot. The game does not initialise it (ASSUMPTION: 0). */
  steps: number
  random: number
}

export function createFootprintWalker(name: string): FootprintWalker {
  return { lastX: 0, lastY: 0, lastZ: 0, steps: 0, random: footprintSeed(name) }
}

/** Where the marks go: one pool per BASE polygon, and which pool each sector draws on. */
export interface FootprintGround {
  pools: readonly FootprintPool[]
  /** Pool index per nav sector, -1 for a sector that takes no marks. */
  baseOfSector: readonly number[]
  /** World → map pixels. */
  project(x: number, y: number, z: number): readonly [number, number]
}

/**
 * One AcPisar tick in person mode (FUN_00520410 → FUN_0051f630): at most one mark. Returns
 * whether it left one.
 */
export function leaveFootprint(
  walker: FootprintWalker,
  unit: { x: number; y: number; z: number; angle: number },
  sector: NavSector | undefined,
  ground: FootprintGround,
): boolean {
  if (!sector) return false
  const pool = ground.pools[ground.baseOfSector[sector.index] ?? -1]
  if (!pool) return false
  const { x, y, z, angle } = unit
  if (!(z - ON_GROUND_MARGIN < sectorZ(sector, x, y))) return false
  if (x === walker.lastX && y === walker.lastY && z === walker.lastZ) return false
  if (Math.hypot(x - walker.lastX, y - walker.lastY) < FOOTPRINT_SPACING) return false

  walker.lastX = x
  walker.lastY = y
  walker.lastZ = z
  walker.steps++
  // The game projects to whole pixels (FUN_0051f4e0); ASSUMPTION: truncating, like the rest.
  const [sx, sy] = ground.project(x, y, z)
  const [value, random] = nextRandom(walker.random)
  walker.random = random
  const [dx, dy] = footOffset(angle, walker.steps, value)
  pool.push(Math.trunc(sx) + dx, Math.trunc(sy) + dy, footprintDir(angle))
  return true
}

/** A ground polygon of the VOL, in world coordinates: points relative to its centre. */
export interface GroundPolygon {
  name: string
  cx: number
  cy: number
  points: readonly (readonly [number, number])[]
}

/**
 * Pools and sector links as the game builds them: the polygons whose name starts with `BASE`
 * (at most 10, ASSUMPTION: in file order), each with `capacity / count` marks, and every snow
 * sector linked to the first of them that holds its centroid (FUN_0057bee0, FUN_00622460).
 */
export function footprintGround(
  mesh: NavMesh,
  polygons: readonly GroundPolygon[],
  capacity: number,
  project: FootprintGround['project'],
): FootprintGround {
  const bases = polygons
    .filter((p) => p.name.startsWith('BASE'))
    .slice(0, MAX_FOOTPRINT_BASES)
    .map((p) => p.points.map(([x, y]) => [p.cx + x, p.cy + y] as Point))
  const perBase = bases.length > 0 ? Math.floor(capacity / bases.length) : 0
  const baseOfSector = mesh.sectors.map((s) =>
    s.typeId === SNOW_SECTOR_TYPE
      ? bases.findIndex((points) => containsPoint(points, s.centroid[0], s.centroid[1]))
      : -1,
  )
  return { pools: bases.map(() => new FootprintPool(perBase)), baseOfSector, project }
}
