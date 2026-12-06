// The commandos' voices, as the game picks and plays them (docs/motor/voces.md). Pure: what sounds
// and for how long is up to a VoicePlayer, and the time comes from outside.

/**
 * The six kinds of line, in the game's order (the type index of FUN_0055f9a0). SE: selected (the
 * interface of only that commando is activated); MV: an order to walk. The others are not used
 * yet: NM and IM, when an action fails; SD and DI, from the damage handler (FUN_00513210).
 */
export const VOICE_TYPES = ['SE', 'MV', 'NM', 'IM', 'SD', 'DI'] as const
export type VoiceType = (typeof VOICE_TYPES)[number]

/**
 * The game's voices (0x76a7a8: name → index; 0x76a4a8: `char *[8][6][4]`, a WAV of ESA per
 * slot). By the commando's name (`bicho+0x14`), the prefix of its files and how many lines of
 * each kind it has, in the order of VOICE_TYPES. A kind's lines fill its first slots.
 */
const TABLE = [
  ['COMANDO', 'GB', [1, 4, 3, 3, 3, 4]],
  ['FRANCOT', 'SN', [1, 3, 3, 4, 3, 4]],
  ['LANCHERO', 'MA', [1, 3, 3, 3, 3, 4]],
  ['ARTIFIC', 'SA', [1, 3, 3, 3, 3, 4]],
  ['CONDUC', 'DR', [1, 4, 3, 3, 3, 4]],
  ['ESPIA', 'SP', [1, 3, 3, 3, 3, 4]],
  ['PILOTO', 'PI', [1, 3, 2, 2, 3, 4]],
  ['PRESO', 'PR', [1, 3, 1, 3, 4, 4]],
] as const

/** Slots per kind of line. */
const SLOTS = 4

/** A commando's lines: per kind, its four slots (`''` when empty), named as the WAV of ESA. */
export type VoiceLines = Record<VoiceType, readonly string[]>

/** The lines of each commando, by its name. */
export const VOICES: Readonly<Record<string, { index: number; lines: VoiceLines }>> =
  Object.fromEntries(
    TABLE.map(([name, prefix, counts], index) => {
      const lines = {} as Record<VoiceType, string[]>
      VOICE_TYPES.forEach((type, t) => {
        lines[type] = Array.from({ length: SLOTS }, (_, s) =>
          s < counts[t]! ? `${prefix}${type}${String(s + 1).padStart(2, '0')}` : '',
        )
      })
      return [name, { index, lines }]
    }),
  )

/** Every line of a commando (none if it has no voice). */
export function linesOf(name: string): string[] {
  const voice = VOICES[name.toUpperCase()]
  return voice ? VOICE_TYPES.flatMap((type) => voice.lines[type].filter(Boolean)) : []
}

/**
 * The slot each turn of a counter (0–15) says (0x76a7e8). Turns on an empty slot are skipped, so
 * a kind with three lines goes 0 1 2 1 0 2 1 2 0 2 0 1 and starts over.
 */
export const LINE_ORDER = [0, 1, 2, 3, 1, 3, 0, 2, 3, 1, 2, 0, 2, 0, 3, 1] as const

/**
 * Which line a commando says next, of each kind: a counter per kind (`bicho+0x244`). They all
 * start at the commando's index in the table (FUN_0055ef80), on a full slot.
 */
export class LinePicker {
  private readonly counters: number[]
  private readonly lines: VoiceLines

  constructor(name: string) {
    const voice = VOICES[name.toUpperCase()]
    if (!voice) throw new Error(`${name} has no voice`)
    this.lines = voice.lines
    this.counters = VOICE_TYPES.map((type) => this.full(type, voice.index))
  }

  /** The line it says next of this kind. */
  line(type: VoiceType): string {
    return this.slot(type, this.counters[VOICE_TYPES.indexOf(type)]!)
  }

  /** On to the next full slot, after saying one (FUN_0055f9a0). */
  advance(type: VoiceType) {
    const t = VOICE_TYPES.indexOf(type)
    this.counters[t] = this.full(type, this.counters[t]! + 1)
  }

  private slot(type: VoiceType, counter: number): string {
    return this.lines[type][LINE_ORDER[counter]!]!
  }

  /** The first counter from `counter` on whose slot is full. Every kind has a line. */
  private full(type: VoiceType, counter: number): number {
    for (let i = 0; i < LINE_ORDER.length; i++) {
      const c = (counter + i) % LINE_ORDER.length
      if (this.slot(type, c)) return c
    }
    throw new Error(`no ${type} lines`)
  }
}

/** What plays the WAV. */
export interface VoicePlayer {
  /**
   * Starts a line. Returns its length (ms) and something to stop it with, or null if it could not
   * start it (not loaded yet, no audio).
   */
  play(line: string): { duration: number; stop(): void } | null
}

/** The length the game gives a line whose sample length it does not know (FUN_005f7360), ms. */
const UNKNOWN_LENGTH_MS = 500

/**
 * The game's rule for the voices (FUN_0055f9a0 → FUN_005f7520): one at a time in the whole game.
 * A commando says nothing while it or another one is talking, except DI, which cuts its own line
 * (but not another's). A line that is not said is lost: the counter stays.
 */
export class Voices {
  private readonly pickers = new Map<string, LinePicker | null>()
  /** Who is talking (9 channels in the game, one per commando): until when, and its line. */
  private readonly talking = new Map<string, { until: number; stop(): void }>()

  private readonly player: VoicePlayer
  private readonly now: () => number

  constructor(player: VoicePlayer, now: () => number) {
    this.player = player
    this.now = now
  }

  /**
   * `unit` (with the commando's name `name`) says its next line of `type`, if it may. True if it
   * took its turn: the line started, or the player could not start it (the game gives the turn up
   * too).
   */
  say(unit: string, name: string, type: VoiceType): boolean {
    const picker = this.picker(unit, name)
    if (!picker) return false
    this.release()
    const own = this.talking.get(unit)
    if (own) {
      if (type !== 'DI') return false
      own.stop()
      this.talking.delete(unit)
    }
    if (this.talking.size > 0) return false
    const started = this.player.play(picker.line(type))
    if (started) {
      const length = started.duration > 0 ? started.duration : UNKNOWN_LENGTH_MS
      this.talking.set(unit, { until: this.now() + length, stop: started.stop })
    }
    picker.advance(type)
    return true
  }

  /** Whether anyone is talking. */
  get busy(): boolean {
    this.release()
    return this.talking.size > 0
  }

  /** Stops everyone (FUN_005f74a0, when a mission is loaded). */
  silence() {
    for (const { stop } of this.talking.values()) stop()
    this.talking.clear()
  }

  /** Frees the ones that are done (FUN_005f7770, every frame). */
  private release() {
    const now = this.now()
    for (const [unit, { until }] of this.talking) if (now > until) this.talking.delete(unit)
  }

  private picker(unit: string, name: string): LinePicker | null {
    if (!this.pickers.has(unit)) {
      this.pickers.set(unit, VOICES[name.toUpperCase()] ? new LinePicker(name) : null)
    }
    return this.pickers.get(unit)!
  }
}
