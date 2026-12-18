// A vehicle that blows up (ClassAcExplotaVeh, the truck's acExplotaVeh): ClassAcExplotaBase, as
// the houses and the trees, with its own receptor (ReceptorImpactosVeh), its explosion
// (ProductorDanoDef) and its fire (AnimLlamaradasDinamico): flames that come and go round its
// volume, and its sequence changed for its wreck. Pure: the world gives it the impacts and answers
// its events. docs/motor/explosiones.md.

import { nextRandom, footprintSeed } from './footprints'
import { hitDestructible, FADE_STEP, FIRE_LOOP, LOOP_VOLUME, RUIN } from './destructible'
import type { Vec3 } from './explosion'
import type { Point } from './nav/navMesh'
import type { AttachedSound } from './sound'

/**
 * The counts its receptor starts with (FUN_00506380): 30 shots, one bomb or one minor explosion
 * blow it up. −1 the rest. `.IMPACTOS` changes them.
 */
export const VEHICLE_IMPACTS: Readonly<Record<string, number>> = {
  DISPARO: 30,
  BOMBA: 1,
  EXPLOSIONMENOR: 1,
}
/** Its explosion's type when `.TIPOIMPACTO` is not given (FUN_00506380): EXPLOTAVEH. */
export const VEHICLE_BLAST_TYPE = 0x10

/**
 * AnimLlamaradasDinamico's defaults (FUN_00501ed0): its flames are GRNDEXPL.ANM's EXPL_SOLIDA2
 * (`.ANIM`? and `.SECUENCIA`?: the keys at `0x6e5ec0` and `0x6e5ebc`), it burns 48 ticks
 * (`.TIEMPO`), its wreck is the vehicle's EXPLOTADO (`.SECEXPLO`), and its loop is YAMA (set by
 * FUN_00506380 before `.SONFISBUCLADO`).
 */
export const WRECK_DEFAULTS = {
  flameAnim: 'GRNDEXPL',
  flameSequence: 'EXPL_SOLIDA2',
  burnTime: 48,
  wreckSequence: 'EXPLOTADO',
  loop: FIRE_LOOP,
} as const
/** How many ticks after it starts burning the vehicle shows its wreck (`+0xcc`, 4). */
export const WRECK_DELAY = 4
/**
 * The pieces it throws when it shows its wreck (FUN_00483990(bicho, 10, 20)): 10, of its ANM's
 * EXPLOSIONPIECEn, up to 20 high.
 */
export const DEBRIS = { pieces: 10, height: 20 } as const

export interface WreckInit {
  /** Its receptor's counts, by impact type (`impactCounts`). */
  counts: readonly number[]
  /** Its explosion (`.RADIO`, `.DANO`, its type); none if the radius is 0. */
  blast: { type: number; radius: number; power: number } | null
  /** `.TIEMPO`: ticks it burns. */
  burnTime: number
  /** `.SONFIS`, once when it starts burning (XPLO for the truck), or null. */
  burst: string | null
  /** Its fire's loop, or null. */
  loop: string | null
  /** `.SECEXPLO`: the sequence of its ANM it shows once wrecked. */
  wreckSequence: string
  /** The ANM and sequence of its flames. */
  flameAnim: string
  flameSequence: string
}

export interface Wreck extends WreckInit {
  /** The vehicle's token: it does not count its own explosion. */
  readonly id: string
  /** What is left of each impact type before it gives way (−1: that type does nothing). */
  left: number[]
  /** ClassAcExplotaBase's state (RUIN): standing, being destroyed, destroyed. */
  state: number
  /** Its step while it is being destroyed: 1 start, 2 burning, 3 put out. */
  step: number
  /** The fire's counter (`+0xa4`), from `.TIEMPO` down. */
  counter: number
  /** It shows its wreck (`+0xc8`). */
  wrecked: boolean
  /** The fire's random numbers (FUN_005c0930). OURS: seeded with its name. */
  seed: number
  /** Its fire's loop while it plays. */
  sound: AttachedSound | null
}

export function createWreck(id: string, init: WreckInit): Wreck {
  return {
    ...init,
    id,
    left: [...init.counts],
    state: RUIN.standing,
    step: 0,
    counter: 0,
    wrecked: false,
    seed: footprintSeed(id),
    sound: null,
  }
}

/**
 * MSGA_IMPACTO on it (ClassAcExplotaBase, FUN_00501b40 → FUN_00500750, with ReceptorImpactosVeh
 * FUN_00506230 → FUN_005001f0): as a house's (`hitDestructible`). ReceptorImpactosVeh also leaves
 * out a run-over (ATROPELLO) by something lighter (`+0x224`), which nothing does here. Returns
 * whether it starts being destroyed.
 */
export function hitWreck(w: Wreck, type: number, from: string | null): boolean {
  return hitDestructible(w, type, from)
}

/** Where the vehicle stands and its volume of collision: its hull turned by its angle, or a cylinder. */
export interface WreckBody {
  x: number
  y: number
  z: number
  angle: number
  height: number
  /** Its `.VOLCOLISION` polygon, as given (not turned); empty for a cylinder. */
  hull: readonly Point[]
  radius: number
}

/** What its tick asks of the world. */
export interface WreckEvents {
  /** It starts burning: its explosion goes off and its `.SONFIS` sounds. */
  started: boolean
  /** It shows its wreck and throws its pieces (`DEBRIS`) this tick. */
  wrecked: boolean
  /** The flames that start this tick, where they are (FUN_005020b0). */
  flames: Vec3[]
}

function random(w: Wreck): number {
  const [value, seed] = nextRandom(w.seed)
  w.seed = seed
  return value
}

/**
 * ClassAcExplotaBase's tick (FUN_004ff6b0) with AnimLlamaradasDinamico, while it is being
 * destroyed:
 * - 1 (FUN_00500ca0): the counter at `.TIEMPO`, `.SONFIS` and the loop; its explosion
 *   (`started`); 2.
 * - 2 (FUN_00502380): with the counter at `.TIEMPO` − 4, its wreck, once (`wrecked`); new flames
 *   round its volume (`flamesOf`); the loop fades in the last 9 ticks; the counter goes down. At
 *   0, 3.
 * - 3 (FUN_004ff9f0): the loop stops, and it is destroyed.
 */
export function stepWreck(w: Wreck, body: WreckBody): WreckEvents {
  const events: WreckEvents = { started: false, wrecked: false, flames: [] }
  if (w.state !== RUIN.burning) return events
  switch (w.step) {
    case 1:
      w.counter = w.burnTime
      w.sound = w.loop ? { effect: w.loop, volume: LOOP_VOLUME } : null
      events.started = true
      w.step = 2
      break
    case 2:
      if (!w.wrecked && w.wreckSequence && w.counter === w.burnTime - WRECK_DELAY) {
        w.wrecked = true
        events.wrecked = true
      }
      events.flames = flamesOf(w, body)
      if (w.sound && w.counter >= 0 && w.counter <= 8) w.sound.volume = w.counter * FADE_STEP
      if (--w.counter <= 0) w.step = 3
      break
    case 3:
      w.sound = null
      w.state = RUIN.ruined
      w.step = 0
      break
  }
  return events
}

/**
 * FUN_00502380's new flames, by the vehicle's volume:
 * - a cylinder: 8 tries; each with `rand % 301 > 200` puts one on its edge (its radius, at an
 *   angle that comes from another number; OURS: that number over 32767 of a turn), 1 further down
 *   the map;
 * - a polygon (turned by its angle): for each corner, with `rand % 301 > 100`, if it is to the
 *   left of the last one taken (smaller x), one on the edge between them at a random point (2
 *   further down), and the corner is the last one taken (the last corner first).
 * Each one between 5 and its height up from its foot, at random.
 */
function flamesOf(w: Wreck, body: WreckBody): Vec3[] {
  const out: Vec3[] = []
  const up = () => body.z + (random(w) * (body.height - 5)) / 32767 + 5
  if (body.hull.length < 3) {
    for (let i = 0; i < 8; i++) {
      if (random(w) % 301 <= 200) continue
      const a = (random(w) / 32767) * 2 * Math.PI
      out.push([body.x + Math.cos(a) * body.radius, body.y + Math.sin(a) * body.radius + 1, up()])
    }
    return out
  }
  const a = (body.angle * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const turn = ([x, y]: Point): Point => [c * x - s * y, s * x + c * y]
  let last = turn(body.hull[body.hull.length - 1]!)
  for (const corner of body.hull) {
    if (random(w) % 301 <= 100) continue
    const p = turn(corner)
    if (p[0] < last[0]) {
      const t = random(w) / 32767
      out.push([
        body.x + last[0] + t * (p[0] - last[0]),
        body.y + last[1] + (p[1] - last[1]) * t + 2,
        up(),
      ])
    }
    last = p
  }
  return out
}
