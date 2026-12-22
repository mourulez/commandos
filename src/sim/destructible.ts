// What an explosion destroys on the map: the houses (ClassAcExplotaCasa) and the trees
// (ClassAcExplotaEstatico), both ClassAcExplotaBase. Each counts the impacts it takes by type
// (ReceptorImpactosPorNumero); when one runs out it is destroyed: its own explosion (ProductorDanoDef),
// its tiles swapped for its ruins and its flames (AnimLlamaradasTiles). Pure: the world gives it the
// impacts and answers its events. docs/motor/explosiones.md.

import { footprintSeed, nextRandom } from './footprints'
import { IMPACT, IMPACT_TYPE_NAMES, blowsUp, type Reachable } from './explosion'
import type { AttachedSound } from './sound'

/** The number of impact types a receptor counts (ReceptorImpactosPorNumero, `counts[18]`). */
export const IMPACT_COUNT = IMPACT_TYPE_NAMES.length

/**
 * The receptor's counts a house starts with (ClassAcExplotaCasa's reader, FUN_00503b40): one bomb,
 * one minor explosion or one tank's shell destroys it. −1: it does not count that type.
 */
export const HOUSE_IMPACTS: Readonly<Record<string, number>> = {
  BOMBA: 1,
  EXPLOSIONMENOR: 1,
  PEPINAZOTANQUE: 1,
}
/** A tree's (ClassAcExplotaEstatico's reader, FUN_00503f00): a bomb, a minor explosion, 8 fires. */
export const STATIC_IMPACTS: Readonly<Record<string, number>> = {
  BOMBA: 1,
  FUEGO: 8,
  EXPLOSIONMENOR: 1,
}

/** The counts of a receptor: `base`, then `overrides` (`.IMPACTOS [ .NAME n … ]`), −1 the rest. */
export function impactCounts(
  base: Readonly<Record<string, number>>,
  overrides: Readonly<Record<string, number>> = {},
): number[] {
  const all = { ...base, ...overrides }
  return IMPACT_TYPE_NAMES.map((name) => all[name] ?? -1)
}

/** ProductorDanoDef's defaults (FUN_00501a10): `.RADIO` 100, `.DANO` 0. */
export const DEFAULT_DAMAGE = { radius: 100, power: 0 } as const
/**
 * The type of a destroyed house's explosion (ClassAcExplotaCasa: EXPLOTACASA, `0x11`) and of a
 * tree's (ClassAcExplotaEstatico: EXPLOTAVEH, `0x10`).
 */
export const HOUSE_BLAST_TYPE = 0x11
export const STATIC_BLAST_TYPE = 0x10

/** AnimLlamaradasTiles' `.TIEMPO` when none is given (FUN_004ffa60): 48 ticks. */
export const DEFAULT_BURN_TIME = 48
/** How many ticks after it starts burning its tiles are swapped (AnimLlamaradasTiles `+0x1c`). */
export const SWAP_DELAY = 4
/** EXPLCASA.ANM's EXPL_SOLIDA2: the flame of a tile, 11 frames (FUN_00503580). */
export const FLAME = { anim: 'EXPLCASA', sequence: 'EXPL_SOLIDA2', frames: 11 } as const
/** How many tries a tick has to light a flame again (FUN_004ffbc0). */
const RELIGHT_TRIES = 5

/** `.CAMBIATILES`: in the VOL polygon `poly`, each tile of the sprite `from` becomes `to`. */
export interface TileSwap {
  poly: string
  pairs: (readonly [from: string, to: string])[]
}

/**
 * A house's sounds (FUN_00503b40): `.SONFIS` once when it starts burning, at 0.75, and its fire's
 * loop. Without `.SONFIS`, by the radius of its volume (`bicho+0x54`): up to 70 XCA0 (a small
 * house), up to 140 XCA1, more XCA2; the loop is YAMA. A tree has none.
 */
export function houseSound(radius: number): string {
  return radius > 140 ? 'XCA2' : radius > 70 ? 'XCA1' : 'XCA0'
}
export const FIRE_LOOP = 'YAMA'
/** The volume `.SONFIS` plays at (FUN_00500df0). */
export const BURST_VOLUME = 0.75
/**
 * The loop's volume in the last 9 ticks of the fire: the counter times this (`0x6ed478`), 0.75 at
 * 8. INFERRED: 0.75 before, as the other sounds attached to something.
 */
export const FADE_STEP = 0.09375
export const LOOP_VOLUME = 0.75

export interface DestructibleInit extends Omit<Reachable, 'sector'> {
  /** Its name: the VOL polygon's (`ARBOL07`, `CASA01A`) or the MIS element's token (`RADIOEXP`). */
  id: string
  kind: 'house' | 'static'
  /** Its receptor's counts, by impact type (`impactCounts`). */
  counts: readonly number[]
  /** `.TIEMPO`: ticks it burns. */
  burnTime: number
  /** `.CAMBIATILES`. */
  swaps: readonly TileSwap[]
  /** `.VOLTOKENLLAMAS`: the polygon whose tiles are its flames, and how many there are. */
  flamePoly: string | null
  flameCount: number
  /** Its own explosion (ProductorDanoDef: `.RADIO`, `.DANO`, its type); none if the radius is 0. */
  blast: { type: number; radius: number; power: number } | null
  /**
   * ProductorDanoDef's `.EVENTO` (`+0x18`): the code it sends the mission as it starts burning,
   * before its explosion. None if not given.
   */
  event?: string | null
  /** `.SONFIS` and the loop, or null for none. */
  burst: string | null
  loop: string | null
  /** Where `.SONFIS` sounds: the middle of its `.CAMBIATILES` polygons (FUN_00500df0). */
  soundAt: readonly [number, number]
  /**
   * What it throws when it starts burning (FUN_00500df0): for each of its `.CAMBIATILES`
   * polygons found, in order, each of its EXTRAINFO ids with an ANM (`debrisAnim`), from the
   * polygon's centre. None if not given.
   */
  debris?: readonly { at: readonly [number, number, number]; anim: string }[]
  /**
   * AcTransmiteImpacto `.CEREBRO`: the other part of a house (`CASA01B`) only passes its impacts
   * on to this one (`CASA01A`).
   */
  forwardTo?: string | null
  /**
   * ProductorDanoDef's `.QUEMA` (`+0x14`, 0 if not given: no element of the game's data gives it):
   * the power of the fire (`FUEGO`) it gives whoever touches it while it burns (`burnsOnContact`).
   * Only an element in the physics' list (`CHOC`) can be touched: 0 for any other.
   */
  burns?: number
}

/** The impact type of what burns on contact (ProductorDanoDef, FUN_005004c0): `FUEGO`. */
export const FIRE_IMPACT_TYPE = IMPACT.fire

/** ClassAcExplotaBase's state (`[10]`): 0 standing, 1 being destroyed, 2 destroyed. */
export const RUIN = { standing: 0, burning: 1, ruined: 2 } as const

export interface Destructible extends DestructibleInit {
  sector: number
  /** What is left of each impact type before it gives way (−1: that type does nothing). */
  left: number[]
  state: number
  /** Its step while it is being destroyed (`[0xb]`): 1 start, 2 burning, 3 the last flames. */
  step: number
  /** The fire's counter (`+0x18`), from `.TIEMPO` down. */
  counter: number
  /** The tiles have been swapped (`+0xc`). */
  swapped: boolean
  /**
   * Its flames, the tiles of its `.VOLTOKENLLAMAS` polygon (FUN_00501000): each one's frame of
   * FLAME on its tile now, or −1 (not drawn). The game sets it as the tile's sprite (FUN_00502ff0).
   */
  flames: number[]
  /** Each flame's counter (`+4`) and whether it is alight (`+0x10`). */
  flameCounters: number[]
  flameAlight: boolean[]
  /** The fire's own random numbers (`+0x10`). OURS: seeded with its name. */
  seed: number
  /** Its fire's loop while it plays. */
  sound: AttachedSound | null
}

export function createDestructible(init: DestructibleInit, sector: number): Destructible {
  return {
    ...init,
    sector,
    left: [...init.counts],
    state: RUIN.standing,
    step: 0,
    counter: 0,
    swapped: false,
    flames: Array.from({ length: init.flameCount }, () => -1),
    flameCounters: Array.from({ length: init.flameCount }, () => 0),
    flameAlight: Array.from({ length: init.flameCount }, () => false),
    seed: footprintSeed(init.id),
    sound: null,
  }
}

/**
 * ClassAcExplotaBase's MSGA_IMPACTO (FUN_00501b40 → FUN_00500750): an impact of a type that blows
 * things up (FUN_004d5e50), not its own, on one still standing; its receptor (FUN_005001f0)
 * counts it down when the type counts (above 0), and it gives way when it reaches 0. Returns
 * whether it starts being destroyed: the world ticks it from the next tick.
 */
export function hitDestructible(
  d: Pick<Destructible, 'id' | 'state' | 'step' | 'left'>,
  type: number,
  from: string | null,
): boolean {
  if (d.state !== RUIN.standing || from === d.id || !blowsUp(type)) return false
  if (type < 0 || type >= d.left.length || d.left[type]! <= 0) return false
  if (--d.left[type]! !== 0) return false
  d.state = RUIN.burning
  d.step = 1
  return true
}

/**
 * MSGA_COLISION_DINAMICA on it (FUN_00501b40): while it is being destroyed (`[10]` = 1, from the
 * impact it gives way to until its receptor, once the fire is over, takes it out of the physics'
 * list: FUN_004ff6b0's step 3, ReceptorImpactosDef method 4, FUN_00501530) and if it has a
 * ProductorDanoDef (`+0x38`, which its tick keeps from its first tick of the mission), it passes
 * the contact on to it (FUN_004ff680), whose method 1 (FUN_005004c0) sends whoever touches it
 * MSGA_IMPACTO of type `FUEGO` and power `.QUEMA`, from itself (FUN_00587990), if `.QUEMA` is not
 * 0. Returns that power, or 0 for nothing.
 */
export function burnsOnContact(d: Pick<Destructible, 'state' | 'burns'>): number {
  return d.state === RUIN.burning ? (d.burns ?? 0) : 0
}

/** What a destructible's tick asks of the world. */
export interface DestructibleEvents {
  /** It starts burning: its explosion goes off (ProductorDanoDef `m8`) and its `.SONFIS` sounds. */
  started: boolean
  /** Its tiles are swapped this tick (`swaps`). */
  swapped: boolean
}

function random(d: Destructible): number {
  const [value, seed] = nextRandom(d.seed)
  d.seed = seed
  return value
}

/**
 * ClassAcExplotaBase's tick (FUN_004ff6b0), while it is being destroyed:
 * - 1: the fire starts (FUN_00500df0): each flame on a random frame (0–10), the counter at
 *   `.TIEMPO`; its explosion and its sound (`started`); 2.
 * - 2: the fire's tick (FUN_005036c0): with the counter at `.TIEMPO` − 4, the tiles are swapped,
 *   once; a flame out lights again (FUN_004ffbc0: up to 5 tries at a random one); the flames move
 *   on (FUN_00503580); the loop fades in the last 9 ticks; the counter goes down. At 0, 3.
 * - 3: the flames move on, none lights again; when none is left (FUN_005037c0), destroyed.
 */
export function stepDestructible(d: Destructible): DestructibleEvents {
  const events: DestructibleEvents = { started: false, swapped: false }
  if (d.state !== RUIN.burning) return events
  switch (d.step) {
    case 1:
      for (let i = 0; i < d.flames.length; i++) {
        d.flameCounters[i] = random(d) % FLAME.frames
        d.flameAlight[i] = true
      }
      d.counter = d.burnTime
      d.sound = d.loop ? { effect: d.loop, volume: LOOP_VOLUME } : null
      events.started = true
      d.step = 2
      break
    case 2:
      if (!d.swapped && d.counter === d.burnTime - SWAP_DELAY) {
        d.swapped = true
        events.swapped = true
      }
      relight(d)
      burn(d)
      if (d.sound && d.counter >= 0 && d.counter <= 8) d.sound.volume = d.counter * FADE_STEP
      if (--d.counter <= 0) d.step = 3
      break
    case 3:
      if (burn(d) === 0) {
        d.sound = null
        d.state = RUIN.ruined
        d.step = 0
      }
      break
  }
  return events
}

/** FUN_004ffbc0: up to 5 tries at a random flame; the first one out lights again, on frame 0. */
function relight(d: Destructible): void {
  if (d.flames.length === 0) return
  for (let i = 0; i < RELIGHT_TRIES; i++) {
    // The game first picks one of its flame polygons (`rand % n`); there is one.
    random(d)
    const k = random(d) % d.flames.length
    if (!d.flameAlight[k]) {
      d.flameCounters[k] = 0
      d.flameAlight[k] = true
      return
    }
  }
}

/**
 * FUN_00503580: each flame alight shows the frame of its counter on its tile and its counter goes
 * up (FUN_00502ff0); with the counter past the last frame, it goes out and its tile shows nothing.
 * Returns how many showed a frame.
 */
function burn(d: Destructible): number {
  let alight = 0
  for (let i = 0; i < d.flames.length; i++) {
    if (!d.flameAlight[i]) continue
    const frame = d.flameCounters[i]!
    if (frame >= FLAME.frames) {
      d.flameCounters[i] = 0
      d.flameAlight[i] = false
      d.flames[i] = -1
      continue
    }
    d.flames[i] = frame
    d.flameCounters[i] = frame + 1
    alight++
  }
  return alight
}
