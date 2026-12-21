// AcVigilar in calm: the head of the vision sweeps from side to side while the body stays still,
// and with an elliptic vision the range shrinks as the head turns. Only the vision moves: the
// sprite does not change. See docs/motor/vision.md.

import { setHead, setHeadRange, zoomIn, type Viewer, type VisionState } from './vision'

/** What AcVigilar is set up with (EntityWatch). */
export interface WatchParams {
  /** Degrees to each side; 0 does not sweep. */
  sweep: number
  /** Ticks of a whole sweep; 0 does not sweep. */
  period: number
  elliptic: boolean
  /** `.CARISMA` (`+0x20`): the priority it tells the head where to look with. 400 without it. */
  charisma?: number
}

/** AcVigilar's `.CARISMA` in the soldiers' macros (BAP1.MAC, BAP2.MAC). */
export const WATCH_CHARISMA = 400

/** A point in the world; (0, 0, 0) is none to AcVigilar. */
export type Point3 = [number, number, number]

/**
 * One entry of AcVigilar's table of footprints (`+0x88`): the footprint's info (AcPisada
 * `+0x28..`) as it was when it was let through: active, life, its number among its owner's, the
 * owner's facing and the owner.
 */
export interface PrintEntry {
  active: boolean
  life: number
  n: number
  angle: number
  owner: string | null
}

/** The table's entries (`+0x8c..`, zeroed by the constructor FUN_0053cb90). */
export const PRINT_ENTRIES = 15

export interface WatchState extends WatchParams {
  readonly charisma: number
  /** The sweep's clock (`+0x18`), one up every tick. */
  clock: number
  /**
   * MSGA_SET_ANGULO_BARRIDO from the brain (`+0x28`): the sweep it uses instead of its own until
   * MSGA_RESTAURAR_ANGULO_BARRIDO; null: its own (`+0x2c`).
   */
  sweepOverride: number | null
  /** MSGA_FIJAR_VISTA from the brain (`+0x34`): the head follows an element, with no sweep. */
  fixed: boolean
  /** `+0x38`: the element it is fixed on. */
  fixedOn: string | null
  /** `+0x58`: where that element was seen in this tick ((0, 0, 0): not seen). */
  point: Point3
  /** `+0x64..+0x6c`: the last point it looked at. */
  lastPoint: Point3
  /** `+0x70`: ticks to the next MSGO_VISTA_ZOOMIN while fixed. */
  zoomClock: number
  /** `+0x74`: ticks in a row it has not seen the element it is fixed on. */
  lost: number
  /** `+0x84`: the last head angle it handed the vision, from -180 to 180 (MSGA_VIGILAR_ON). */
  head: number
  /** `+0x88`: how many entries of the footprints' table are taken. */
  printCount: number
  /**
   * `+0x8c..`: the footprints' table. One more entry than it has, zeroed: the filter's slip
   * (`footprintNews`) reads and writes the one after the last.
   */
  prints: PrintEntry[]
}

/** AcVigilar's start of the clock (FUN_0053cb90): `(T[sum of the name's chars & 15] + 20) · 5`. */
const CLOCK_TABLE = [0, 4, 3, 0, 2, 1, 1, 4, 2, 0, 2, 4, 2, 0, 3, 1] as const

/**
 * The game's difficulty (`ClassEngineJuego+0x54`, `SKILL`): 1, as its constructor leaves it
 * (`0x599233`). With 2 the vision is never elliptic; with 0 an elliptic range is a quarter
 * shorter.
 */
export const SKILL = 1

/** The bicho's name seeds where its sweep starts, so soldiers do not sweep together. */
export function createWatch(params: WatchParams, name: string): WatchState {
  let sum = 0
  // The game adds the name's chars as signed bytes, then keeps the remainder of 16.
  for (const byte of new TextEncoder().encode(name)) sum += byte > 127 ? byte - 256 : byte
  const index = ((sum % 16) + 16) % 16
  return {
    ...params,
    charisma: params.charisma ?? WATCH_CHARISMA,
    clock: (CLOCK_TABLE[index]! + 20) * 5,
    sweepOverride: null,
    fixed: false,
    fixedOn: null,
    point: [0, 0, 0],
    lastPoint: [0, 0, 0],
    zoomClock: 0,
    lost: 0,
    head: 0,
    printCount: 0,
    prints: Array.from({ length: PRINT_ENTRIES + 1 }, () => ({
      active: false,
      life: 0,
      n: 0,
      angle: 0,
      owner: null,
    })),
  }
}

/** The element it is fixed on was seen this tick at `at` (the watcher, FUN_0053c350). */
export function watchSaw(watch: WatchState, id: string, at: Point3): void {
  if (watch.fixed && id === watch.fixedOn) watch.point = [...at]
}

/**
 * MSGA_FIJAR_VISTA(name, point) (FUN_0053d010): no sweep; the head follows that element, from
 * that point.
 */
export function fixWatch(watch: WatchState, id: string, at: Point3): void {
  watch.fixedOn = id
  watch.point = [...at]
  watch.fixed = true
  watch.lost = 0
}

/**
 * MSGA_VIGILAR_ON (FUN_0053d010): nothing fixed any more (`+0x34` = 0). If it was fixed and
 * sweeps (`+0x28`, `+0x30` > 0), its clock goes to where the head is, so that the sweep goes on
 * from there: `trunc(DEMORA · asin(head / sweep) / 2π)`, the ratio kept within ±1. It does not
 * put the sweep back (MSGA_RESTAURAR_ANGULO_BARRIDO does).
 */
export function watchOn(watch: WatchState): void {
  const sweepNow = watch.sweepOverride ?? watch.sweep
  if (watch.fixed && sweepNow > 0 && watch.period > 0) {
    const ratio = Math.max(-1, Math.min(1, Math.fround(watch.head / sweepNow)))
    watch.clock = Math.trunc((watch.period * Math.asin(ratio)) / (2 * Math.PI)) >>> 0
  }
  watch.fixed = false
}

/**
 * Whether AcVigilar lets a footprint it sees through to the brain (MSGA_PISADA_VISTA), by its
 * table (FUN_0050e230). Empty, the footprint is the first entry. Otherwise it looks for an entry
 * with the footprint's owner: with one at `i`, the footprint goes through only if it is newer
 * than the entry at `i + 1` (its number higher), and then it is written there, the count left as
 * it was. That `i + 1` is the game's: the code compares and writes the entry after the one it
 * found (the one after the last too, which the port keeps as a spare). With none, it is added
 * unless the table is full.
 */
export function footprintNews(
  watch: WatchState,
  info: { life: number; n: number; angle: number; owner: string },
): boolean {
  const { life, n, angle, owner } = info
  const entry: PrintEntry = { active: true, life, n, angle, owner }
  if (watch.printCount === 0) {
    watch.prints[0] = entry
    watch.printCount = 1
    return true
  }
  for (let i = 0; i < watch.printCount; i++) {
    if (watch.prints[i]!.owner !== info.owner) continue
    if (info.n <= watch.prints[i + 1]!.n) return false
    watch.prints[i + 1] = entry
    return true
  }
  if (watch.printCount === PRINT_ENTRIES) return false
  watch.prints[watch.printCount++] = entry
  return true
}

/**
 * One tick of AcVigilar (FUN_0053da10): the clock goes up and
 * - free, if it sweeps (FUN_0053d8b0), the head is told `sin(2π · (clock mod period) / period) ·
 *   sweep` and the range for that angle (FUN_0053cd60, from the base one), with
 *   MSGO_VISTA_SETANGCABEZA_CHANGEMOD;
 * - fixed, with the element seen in this tick (`+0x58` not (0, 0, 0)), the head is told to look at
 *   it (`lookAt`) and, every 10 ticks, the vision zooms in to its distance plus 40
 *   (MSGO_VISTA_ZOOMIN, FUN_0053c020); not seen, it looks at (0, 0, 0) for three ticks (the game
 *   hands FUN_0053c1d0 the empty point), and on the fourth it lets go (MSGA_ENEMIGO_PERDIDODEVISTA
 *   to the brain, which does nothing with it, and MSGA_VIGILAR_ON).
 * The seen point is emptied every tick.
 */
export function stepWatch(
  watch: WatchState,
  vision: VisionState,
  viewer: Viewer,
  skill = SKILL,
): void {
  watch.clock = (watch.clock + 1) >>> 0
  if (!watch.fixed) sweepHead(watch, vision, skill)
  else if (watch.point[0] !== 0 || watch.point[1] !== 0 || watch.point[2] !== 0) {
    watch.lastPoint = [...watch.point]
    lookAt(watch, vision, viewer, watch.point)
    if (--watch.zoomClock <= 0) {
      const d = Math.hypot(watch.point[0] - viewer.x, watch.point[1] - viewer.y)
      zoomIn(vision, d + FIXED_ZOOM_MARGIN)
      watch.zoomClock = FIXED_ZOOM_TICKS
    }
    watch.lost = 0
  } else if (++watch.lost < FIXED_LOST_TICKS) lookAt(watch, vision, viewer, [0, 0, 0])
  else watchOn(watch)
  watch.point = [0, 0, 0]
}

/** FUN_0053c020: ticks between two zooms, and what it adds to the distance (the double 40.0). */
const FIXED_ZOOM_TICKS = 10
const FIXED_ZOOM_MARGIN = 40
/** Ticks without the fixed element before it lets go (`+0x74` < 4). */
const FIXED_LOST_TICKS = 4

/** FUN_0053d8b0. */
function sweepHead(watch: WatchState, vision: VisionState, skill: number): void {
  const sweep = watch.sweepOverride ?? watch.sweep
  if (watch.period <= 0 || sweep <= 0) return
  const phase = watch.clock % watch.period
  const angle = Math.fround(Math.sin((phase * 2 * Math.PI) / watch.period) * sweep)
  watch.head = angle
  const range = sweepRange(vision.baseRange, angle, watch.elliptic, skill)
  setHeadRange(vision, angle, range, watch.charisma)
}

/**
 * FUN_0053c1d0: the head to the point, from the body's facing, from -180 to 180 (`+0x84`), with
 * MSGO_VISTA_SETANGCABEZA.
 */
function lookAt(watch: WatchState, vision: VisionState, viewer: Viewer, at: Point3): void {
  const to = (Math.atan2(at[1] - viewer.y, at[0] - viewer.x) * 180) / Math.PI
  let head = normalize(to - viewer.angle)
  if (head >= 180) head -= 360
  watch.head = Math.fround(head)
  setHead(vision, head, watch.charisma)
}

/**
 * The range for a head turned `angle` degrees (FUN_0053cd60): the base one, or with an elliptic
 * vision (and a skill other than 2) the ellipse with the base range ahead and a third of it to
 * the sides, `a·b / √(b²·cos² + a²·sin²)`, a quarter shorter with skill 0.
 */
export function sweepRange(range: number, angle: number, elliptic: boolean, skill = SKILL) {
  if (!elliptic || skill === 2) return range
  const a = range
  const b = range / 3
  const rad = angle * 0.017453292519943295
  const r = (a * b) / Math.sqrt((b * Math.cos(rad)) ** 2 + (a * Math.sin(rad)) ** 2)
  return skill === 0 ? r * 0.75 : r
}

/** ClassAcLVigilar's turn in calm (the double 15.0 at `0x6de000`): degrees a tick. */
export const LOOKOUT_STEP = 15

/** ClassAcLVigilar (`acLVigilar`, the patrol boat's): where it has turned the head. */
export interface LookoutState {
  /** `+0x6c`: 0 from its constructor (FUN_0050e8f0); fixed, the target's from the body. */
  angle: number
  /**
   * MSGA_FIJAR_VISTA: the element it follows (`+0x2c`, its name; `+0x28` = 1), where it saw it in
   * this tick (`+0x4c`, emptied every tick; null: not seen) and where last (`+0x58`). Null: calm.
   */
  fixed: { id: string; at: Point3 | null; last: Point3 } | null
}

export function createLookout(): LookoutState {
  return { angle: 0, fixed: null }
}

/** What acLVigilar tells the boat's other actions (the bicho's message, `+0x4c` of its vtable). */
export interface LookoutHost {
  /** The body's facing (FUN_00616ee0). */
  readonly x: number
  readonly y: number
  readonly angle: number
  /** MSGA_ENEMIGO_PERDIDODEVISTA(name, where last), then MSGA_VIGILAR_ON. */
  lost(id: string, last: Point3): void
}

/**
 * One tick of acLVigilar (FUN_0050ebe0). In calm (FUN_0050e350) the head goes round, LOOKOUT_STEP
 * degrees further every tick from the body's facing, which it hands to the vision with
 * MSGO_VISTA_SETANGCABEZA; that also puts the base range back (FUN_005b7730). A whole turn every
 * 24 ticks. Fixed on an element: seen in this tick, the head turns to it (FUN_0050e3d0, from the
 * body's facing, within [−180, 180)); not seen, MSGA_ENEMIGO_PERDIDODEVISTA and MSGA_VIGILAR_ON
 * (calm again, from where the head was). Where it saw it is emptied for the next tick.
 */
export function stepLookout(lookout: LookoutState, vision: VisionState, host?: LookoutHost): void {
  const fixed = lookout.fixed
  if (!fixed) {
    lookout.angle = normalize(lookout.angle + LOOKOUT_STEP)
    vision.headTarget = lookout.angle
    vision.range = vision.baseRange
    return
  }
  const at = fixed.at
  fixed.at = null
  if (!at) {
    lookout.fixed = null
    host?.lost(fixed.id, fixed.last)
    return
  }
  fixed.last = at
  if (!host) return
  let rel = normalize((Math.atan2(at[1] - host.y, at[0] - host.x) * 180) / Math.PI - host.angle)
  if (rel >= 180) rel -= 360
  lookout.angle = rel
  vision.headTarget = normalize(rel)
  vision.range = vision.baseRange
}

/**
 * MSGA_FIJAR_VISTA(name, point) to acLVigilar (FUN_0050eda0): it follows that element, from the
 * point it is told.
 */
export function fixLookout(lookout: LookoutState, id: string, at: Point3): void {
  lookout.fixed = { id, at: [at[0], at[1], at[2]], last: [at[0], at[1], at[2]] }
}

/**
 * MSGA_VISTA_ELEMENTOVISIBLE to acLVigilar (FUN_0050e4c0), for an enemy (its side, FUN_0040893b,
 * 2): after MSGA_ENEMIGO_VISTO to the boat's actions, the element it follows is seen where it is.
 */
export function lookoutSaw(lookout: LookoutState, id: string, at: Point3): void {
  if (lookout.fixed?.id === id) lookout.fixed.at = [at[0], at[1], at[2]]
}

/** MSGA_VIGILAR_ON to acLVigilar: calm, the head going round again. */
export function lookoutOn(lookout: LookoutState): void {
  lookout.fixed = null
}

/**
 * The vision's own tick (Vista01 method 4 → FUN_005b5b80): the head turns towards where it was
 * told, `PASO` degrees a tick at most, taking the short way round, and any action may tell it
 * where to look again (`+0x78` = -1).
 */
export function turnHead(vision: VisionState): void {
  vision.headPriority = -1
  let diff = normalize(vision.headTarget - vision.head)
  if (diff >= 180) diff -= 360
  vision.head =
    Math.abs(diff) <= vision.turn
      ? vision.headTarget
      : normalize(vision.head + Math.sign(diff) * vision.turn)
}

/** Into [0, 360), as the game's FUN_004e5750. */
const normalize = (deg: number) => ((deg % 360) + 360) % 360
