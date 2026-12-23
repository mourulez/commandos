// The general alarm (docs/motor/alarma.md): the zones' sensors, the siren they sound and who is
// given their codes. Pure: src/sim/world/ gives it the noises and the explosions
// (world/sensors.ts), and hands out the codes (world/alarm.ts).

import { NOISE, type NoiseKind } from './noise'

/** A zone's sensor (ClassGestorPorZonas), with the sectors of its area of the SEC. */
export interface ZoneSensorInit {
  /** The area's name: who sends the code (OURS: the game does not say). */
  zone: string
  code: string
  /** Empty if the SEC has no such area, or it has no sectors (CAMP in MAPA0000): never sets off. */
  sectors: ReadonlySet<number>
}

/** An element that sends a code by itself (acSensorSonido, acBuscaAyuda). */
export interface ElementSensorInit {
  /** The element. */
  id: string
  /** `noise`: with every noise of danger it hears. `help`: once, also on seeing a commando. */
  kind: 'noise' | 'help'
  code: string
  /** Where it listens, if it is not a character; null without an ear. */
  ear: readonly [number, number] | null
}

/** A patrol the codes are for: whoever is its corporal is given its orders. */
export interface PatrolEventsInit {
  /** Its first corporal. */
  corporal: string
  /** `.EXITHOME_EVENTS`. */
  exitHome: readonly string[]
  /** `.REACT_EVENTS`. */
  react: readonly string[]
}

/** What the mission gives for its alarm: it does not change. */
export interface AlarmInit {
  sounds: readonly ZoneSensorInit[]
  explosions: readonly ZoneSensorInit[]
  elements: readonly ElementSensorInit[]
  patrols: readonly PatrolEventsInit[]
  /** The elements with `.REACTIVIDADES`, in the order of the MIS, and their codes. */
  reacting: readonly { id: string; codes: readonly string[] }[]
}

export const NO_ALARM: AlarmInit = {
  sounds: [],
  explosions: [],
  elements: [],
  patrols: [],
  reacting: [],
}

/** How many elements with `.REACTIVIDADES` the mission keeps (`+0x2d10`): the next ones are lost. */
export const MAX_REACTING = 20

/**
 * Whether a zone's sensor of sounds takes a noise of this kind (FUN_0060f7e0): only those of danger,
 * the range FUN_0060f610 writes in every record whatever the MIS says.
 */
export const sensorTakes = (kind: NoiseKind): boolean => kind === NOISE.danger

/** FUN_0060f8c0: the sensors of the zones the sector is in, in order. */
export const sensorsAt = (
  sensors: readonly ZoneSensorInit[],
  sector: number,
): readonly ZoneSensorInit[] => sensors.filter((s) => s.sectors.has(sector))

/** The mission's siren (`#SIRN`, `+0x2f48`…`+0x2f54`). Its indicator is lit while it sounds. */
export interface Siren {
  /** `+0x2f4c`: it has not sounded yet. Once a mission. */
  ready: boolean
  /** `+0x2f48`. */
  sounding: boolean
  /** `+0x2f50`. */
  volume: number
}

export const createSiren = (): Siren => ({ ready: true, sounding: false, volume: 0 })

/** `0x465488`: what it starts at, and what it loses each tick (`0x6e06c0`). */
export const SIREN_VOLUME = 0.75
export const SIREN_FADE = 0.0015

/** FUN_00465470: a zone's sensor sounds it, the first time. */
export function startSiren(siren: Siren): void {
  if (!siren.ready) return
  siren.ready = false
  siren.sounding = true
  siren.volume = SIREN_VOLUME
}

/** FUN_004683f0, its tick: it fades (in floats, 500 ticks) and stops for good. */
export function stepSiren(siren: Siren): void {
  if (!siren.sounding) return
  siren.volume = Math.max(0, Math.fround(siren.volume - SIREN_FADE))
  if (siren.volume === 0) siren.sounding = false
}
