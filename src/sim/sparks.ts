// The sparks a vehicle's debris throw while they fly (FUN_00483060 with sparks) and the ones a
// shot's dust throws where it misses (FUN_005d1380): a ClassAcPSChispas with one ClassFireBolt
// particle system. Screen particles: the system lives in map pixels, on the piece's (or the
// dust's) point projected, and its particles fly with their own gravity, change colour every tick
// and die after PARTICLELIFE ticks or 100 pixels away. Pure: the world gives the point on the
// screen. docs/motor/explosiones.md, "Las chispas", and docs/motor/disparo.md.

import { footprintSeed, nextRandom } from './footprints'

/** What a ClassAcPSChispas record fixes (FUN_00520740): the others come with `SparksLaunch`. */
export interface SparksRecord {
  /** `.NPARTICLES` (`+0x1c`). */
  count: number
  /** `.PARTICLELIFE` (`+0x2c`). */
  life: number
  /** `.ANG` (`+0x10`). */
  angle: number
  /** `.POSRAND` (`+0x24`). */
  posRand: number
  /** `.COLOR` (`+0x14`, `+0x16`, `+0x18`). */
  color: readonly [number, number, number]
}

/**
 * FUN_00483060's `.CHISPAS`: `.POS [0 0] .GRAV [0 g] .ANG -90 .ANGRAND a .POSRAND 1
 * .NPARTICLES 32 .PARTICLELIFE 32 .PARTICLETYPE DPIXEL .COLOR [255 200 96]`, with `a` and `g` from
 * the piece's own random numbers.
 */
export const SPARKS: SparksRecord = {
  count: 32,
  life: 32,
  angle: -90,
  posRand: 1,
  color: [255, 200, 96],
}

/** The sector types of water (`sector+0x48`): shallow 1 and deep 3. */
const WATER_TYPES: ReadonlySet<number> = new Set([1, 3])
/** The sector type of snow or sand (2). */
const SNOW_TYPE = 2

/**
 * The colour of a dust's sparks (FUN_005d1380, `0x5d1526`), by the type of the sector under it:
 * water (1 or 3) blue-green; snow or sand (2) white with the map's `.SNOW` (`.GESTORMAPDRAW`,
 * `[mundo+0x1448]+0x20`, FUN_0057c6a0: 1 if it is not given), sand-coloured without it; any other,
 * brown.
 */
export function dustColor(sectorType: number | undefined, snow: boolean): [number, number, number] {
  if (sectorType !== undefined && WATER_TYPES.has(sectorType)) return [0, 150, 160]
  if (sectorType === SNOW_TYPE) return snow ? [200, 190, 210] : [176, 148, 104]
  return [196, 93, 0]
}

/**
 * The record of a dust's sparks (FUN_005d1380, `DAT_007b1190`): `.POS [0 0] .GRAV [0 g] .ANG -90
 * .NPARTICLES 16 .POSRAND 1 .PARTICLETYPE 3 .PARTICLELIFE 32`, its colour by the ground
 * (`dustColor`) and, drawn in this order, `g` = `rand() % 400 / 1000 + 0.2` and `.ANGRAND`
 * `rand() % 60 + 10`, or `rand() % 10 + 10` on water (its colour's red is 0). OURS: the random
 * numbers are `nextRandom`'s from `seed`, not the CRT's. With the next seed.
 */
export function dustSparks(
  sectorType: number | undefined,
  snow: boolean,
  seed: number,
): [SparksRecord & SparksLaunch, number] {
  const color = dustColor(sectorType, snow)
  const [g, s1] = nextRandom(seed)
  const [a, s2] = nextRandom(s1)
  return [
    {
      count: 16,
      life: 32,
      angle: -90,
      posRand: 1,
      color,
      gravity: (g % 400) / 1000 + 0.2,
      angleRand: color[0] === 0 ? (a % 10) + 10 : (a % 60) + 10,
    },
    s2,
  ]
}
/** At most this many are born in a tick (ClassFireBolt `+0x40`). */
const BIRTHS_PER_TICK = 5
/** The system stops being born every this many ticks, for one (`+0x70`). */
const BURST = 5
/** Half the side of the box its sparks live in, around it (FUN_0047df10: 0 + 100). */
const BOX_HALF = 100
/** The speed a spark is born with, by its own factor (`0x6de418`). */
const BIRTH_SPEED = 4
/** Fixed point of a spark's pixel (`0x6e2198`). */
const FIXED = 256

const f = Math.fround

/** One spark (a 0x30 record of the system). */
export interface Spark {
  /** It is alive (state byte 4; 0, free). */
  live: boolean
  /** Ticks since it was born (byte `+1`). */
  age: number
  /** Its place in the colour table, one more each tick (byte `+3`). */
  phase: number
  /** Its colour now, `0xRRGGBB` (`+4`, RGB565 in the game). */
  color: number
  /** Where it is, in map pixels (`+0x14`), and in fixed point (`+8`, ·256, truncated). */
  x: number
  y: number
  xi: number
  yi: number
  /** Its speed (`+0x1c`) and what it gets this tick (`+0x24`). */
  vx: number
  vy: number
  ax: number
  ay: number
  /** Its own factor for the speed it is born with and for its gravity (`+0x2c`). */
  readonly k: number
}

/** A piece's sparks (ClassAcPSChispas and its ClassFireBolt). */
export interface Sparks {
  readonly sparks: Spark[]
  /** Its record's `.PARTICLELIFE`, `.ANG` and `.POSRAND`. */
  readonly life: number
  readonly angle: number
  readonly posRand: number
  /** Free ones (`+0x74`). */
  free: number
  /** Born this tick (`+0x40`). */
  born: number
  /** It does not give birth (`+0x1c`). */
  stopped: boolean
  /** Ticks before it stops (`+0x70`). */
  countdown: number
  /** Where it is (`+0x50`) and where it was (`+0x58`), map pixels. */
  x: number
  y: number
  lastX: number
  lastY: number
  /** The box its sparks live in (`+0x20`…`+0x2c`): x, y, width, height, whole map pixels. */
  readonly box: [number, number, number, number]
  /** Its random numbers (`+0x78`, seeded with `FIREBOLT`). */
  seed: number
  readonly angleRand: number
  readonly gravity: number
  /** Its colour table (`+0x84`, 16 colours). */
  readonly colors: readonly number[]
  /**
   * The action's state (`+0x24`): `on` (2) while it gives birth, until the piece stops
   * (MSGA_CHISPAS_OFF); then off (1) until its last spark dies (MSGA_BURBUJAS_REALEND): `done`.
   */
  on: boolean
  done: boolean
}

/** What a piece's sparks are thrown with: `.ANGRAND` and `.GRAV`'s y. */
export interface SparksLaunch {
  angleRand: number
  gravity: number
}

/**
 * The colour table (FUN_00480020): from the colour to twice it (FUN_0047da10: at most 255) in
 * sixteenths, 0…8, and back, 9…15 as 7…1. In RGB565, as the game draws it.
 */
export function sparkColors(color: readonly [number, number, number]): number[] {
  const to = color.map((c) => Math.min(255, Math.max(0, c * 2)))
  const step = color.map((c, i) => f((to[i]! - c) * 0.0625))
  const at = color.map((c) => f(c))
  const table: number[] = Array.from({ length: 16 }, () => 0)
  for (let i = 0; i <= 8; i++) {
    const [r, g, b] = at.map((c) => Math.trunc(c)) as [number, number, number]
    const rgb565 = ((((r & 0xf8) << 5) + (g & 0xfc)) << 3) + (b >> 3)
    table[i] = rgb888(rgb565)
    if (i > 0 && i < 8) table[16 - i] = table[i]!
    for (let c = 0; c < 3; c++) at[c] = f(at[c]! + step[c]!)
  }
  return table
}

function rgb888(c: number): number {
  return (((c >> 11) & 0x1f) << 19) | (((c >> 5) & 0x3f) << 10) | ((c & 0x1f) << 3)
}

/**
 * A piece's sparks as they are made (FUN_00521070 → FUN_0047e500, FUN_0047dba0, FUN_0047e340):
 * all free and stopped, the box around the origin, with its `record` (the debris' SPARKS unless
 * told). `counter` is the game's count of sparks ever made (`0x77c8e4`): each takes the next one
 * as its colour phase. With the next counter.
 */
export function createSparks(
  launch: SparksLaunch,
  counter: number,
  record: SparksRecord = SPARKS,
): [Sparks, number] {
  const n = record.count
  const step = f(1 / (n * 100))
  const sparks: Spark[] = []
  let c = counter
  for (let i = 0; i < n; i++) {
    // Every other one is born faster and falls faster: 0.8 or more; the odd ones, 0.8.
    const v = i & 1 ? 0 : f((i % 100) / 100 + f(i / 100) * step)
    c = (c + 1) >>> 0
    sparks.push({
      live: false,
      age: 0,
      phase: c & 0xff,
      color: 0,
      x: 0,
      y: 0,
      xi: 0,
      yi: 0,
      vx: 0,
      vy: 0,
      ax: 0,
      ay: 0,
      k: f(v * 0.5 + f(0.8)),
    })
  }
  return [
    {
      sparks,
      life: record.life,
      angle: record.angle,
      posRand: record.posRand,
      free: n,
      born: 0,
      stopped: true,
      countdown: 0,
      x: 0,
      y: 0,
      lastX: 0,
      lastY: 0,
      box: [-BOX_HALF, -BOX_HALF, 2 * BOX_HALF, 2 * BOX_HALF],
      seed: footprintSeed('FIREBOLT'),
      angleRand: launch.angleRand,
      gravity: f(launch.gravity),
      colors: sparkColors(record.color),
      on: true,
      done: false,
    },
    c,
  ]
}

/**
 * The sparks' tick (ClassAcPSChispas, FUN_00521150), after the piece's: the system moves its
 * sparks (FUN_0047dd20) and, while `on`, goes to `at` (the piece's point on the screen,
 * truncated) and keeps giving birth; once off, it stops and is done when none is left.
 *
 * OURS: the game moves the sparks only if it drew them on the last frame (or none was alive); here
 * they always move.
 */
export function stepSparks(s: Sparks, at: readonly [number, number] | null): void {
  if (s.done) return
  const n = s.sparks.length
  // Moved this tick (`+0x34`): some was alive on the last frame, or the first one comes alive.
  const moved = s.free < n || (n !== 0 && !s.stopped && s.countdown !== 1)
  move(s)
  if (s.on && at) {
    s.x = f(Math.trunc(at[0]))
    s.y = f(Math.trunc(at[1]))
    if (s.stopped) {
      s.countdown = BURST
      s.stopped = false
    }
    return
  }
  s.stopped = true
  if (!moved && s.free >= n) s.done = true
}

/** FUN_0047dd20: the countdown, the box after the system, the sparks. */
function move(s: Sparks): void {
  if (s.countdown !== 0 && --s.countdown === 0) s.stopped = true
  if (s.x !== s.lastX || s.y !== s.lastY) {
    s.box[0] += Math.trunc(s.x - s.lastX)
    s.box[1] += Math.trunc(s.y - s.lastY)
    s.lastX = s.x
    s.lastY = s.y
  }
  s.born = 0
  const n = s.sparks.length
  if (n !== 0 && s.free === n && !s.stopped) {
    // The first one comes alive as it was, to start the system.
    s.sparks[0]!.live = true
    s.free--
  }
  for (const p of s.sparks) stepSpark(s, p)
}

/** FUN_0047e470: one spark. */
function stepSpark(s: Sparks, p: Spark): void {
  const givesBirth = !s.stopped && s.born < BIRTHS_PER_TICK
  if (!p.live) {
    if (givesBirth) {
      p.live = true
      s.free--
      birth(s, p)
    }
    return
  }
  if (dies(s, p)) {
    if (givesBirth) birth(s, p)
    else {
      p.live = false
      s.free++
    }
  }
  // `.GRAV`'s x is 0.
  p.ay = f(s.gravity + p.ay)
  fly(s, p)
}

/** FUN_0047e2e0: a year older; dead if too old or out of its box. */
function dies(s: Sparks, p: Spark): boolean {
  p.age = (p.age + 1) & 0xff
  if (p.age >= s.life) return true
  const [bx, by, bw, bh] = s.box
  const x0 = bx * FIXED
  const y0 = by * FIXED
  return !(x0 <= p.xi && p.xi < (bx + bw) * FIXED && y0 <= p.yi && p.yi < (by + bh) * FIXED)
}

/** FUN_0047e0d0: born where the system is, give or take `.POSRAND`, at its angle and speed. */
function birth(s: Sparks, p: Spark): void {
  let angle = f(s.angle)
  if (s.angleRand !== 0) angle = f(angle + (roll(s) % (2 * s.angleRand + 1)) - s.angleRand)
  const speed = f(p.k * BIRTH_SPEED)
  const rad = (angle * Math.PI) / 180
  const vx = f(Math.cos(rad) * speed)
  const vy = f(Math.sin(rad) * speed)
  // `.POSRAND` (1): y first, then x.
  const spread = s.posRand
  const dy = (roll(s) % (2 * spread + 1)) - spread
  const dx = (roll(s) % (2 * spread + 1)) - spread
  p.x = f(s.x + dx)
  p.y = f(s.y + dy)
  s.born++
  p.vx = vx
  p.vy = vy
  p.age = 0
  p.yi = Math.trunc(p.y * FIXED)
  p.xi = Math.trunc(FIXED * p.x)
  p.color = s.colors[15 & p.phase]!
}

/** FUN_0047c830: its gravity by its factor, then its speed and its place; its next colour. */
function fly(s: Sparks, p: Spark): void {
  const ax = f(p.k * p.ax)
  const ay = f(p.ay * p.k)
  p.vx = f(ax + p.vx)
  p.vy = f(p.vy + ay)
  p.x = f(p.vx + p.x)
  p.y = f(p.vy + p.y)
  p.ax = 0
  p.ay = 0
  p.yi = Math.trunc(p.y * FIXED)
  p.xi = Math.trunc(FIXED * p.x)
  p.phase = (p.phase + 1) & 0xff
  p.color = s.colors[15 & p.phase]!
}

function roll(s: Sparks): number {
  const [r, next] = nextRandom(s.seed)
  s.seed = next
  return r
}
