// The noises the ears can hear (the global `[0x7812b4]` of the game): what a shot, an explosion or
// a voice leaves for whoever listens, apart from the sound the player hears (sound.ts). Two lists,
// as in the game: the ones made once, which stay to the end of the next tick, and the ones that
// last, which are there until whoever makes them stops. Pure and plain data; nobody hears them yet
// (SOL-01). docs/motor/ruidos-eventos.md.

import type { Vec3 } from './shot'

/** The noise's type (`+0x00`): what the ear turns it into (MSGA_SONIDO_AMBIENTE, …_ATENCION, …_PELIGRO). */
export const NOISE = { ambient: 1, attention: 2, danger: 3 } as const
export type NoiseKind = (typeof NOISE)[keyof typeof NOISE]

/**
 * The codes of the game's table of radii (`0x7712e0`, 28 entries). A noise with any other code
 * (CUCH, MIRI) is not kept (FUN_005d8ff0), so it cannot be made here.
 */
export type NoiseCode =
  | 'DIS1'
  | 'ALTO'
  | 'VMUE'
  | 'DETE'
  | 'ALRM'
  | 'ATAK'
  | 'ESPI'
  | 'QIEN'
  | 'SOLD'
  | 'LADR'
  | 'SIRN'
  | 'TELF'
  | 'CLXN'
  | 'DCOY'
  | 'TKTK'
  | 'CLBA'
  | 'FTRN'
  | 'PING'
  | 'PIPA'
  | 'FUSL'
  | 'MET0'
  | 'MET1'
  | 'METL'
  | 'METT'
  | 'XGRA'
  | 'TNKS'
  | 'XPLO'
  | 'MXPL'

/** What a weapon or a voice says about its noise; who makes it says where. */
export interface NoiseMade {
  kind: NoiseKind
  code: NoiseCode
}

/**
 * A noise (the record of 0x2c bytes FUN_005da150 fills). The game keeps two points in it, the one
 * it is heard round (`+0x1c`, sector `+0x28`) and another (`+0x0c`, `+0x18`: a PING's shooter,
 * the same one for the rest) that neither the brains nor the patrols read: only the first is here.
 */
export interface Noise extends NoiseMade {
  /** `+0x08`: the character or the object that makes it. Nobody hears its own. */
  by: string
  /** Where it is heard round, and what the one who hears it goes to. */
  at: Vec3
  sector: number
}

/** A noise made once, and how many times `ageNoises` has seen it: 0 in the tick it is made in. */
export interface OneShotNoise extends Noise {
  age: number
}

/** How many the game keeps of each list (FUN_005d8ff0, FUN_005d92c0): the next ones are lost. */
export const MAX_NOISES = 128
export const MAX_LASTING_NOISES = 32

/** FUN_005da150 → FUN_005d8ff0: a noise made once. Lost if the list is full. */
export function addNoise(noises: OneShotNoise[], noise: Noise): void {
  if (noises.length < MAX_NOISES) noises.push({ ...noise, age: 0 })
}

/** FUN_005d9840(1) → FUN_005d92c0: a noise starts. One already on stays as it is. */
export function startNoise(lasting: Noise[], noise: Noise): void {
  if (lasting.some((n) => n.by === noise.by && n.code === noise.code)) return
  if (lasting.length < MAX_LASTING_NOISES) lasting.push({ ...noise })
}

/** FUN_005d9840(0) → FUN_005d9370: it stops, and the last of the list takes its place. */
export function stopNoise(lasting: Noise[], by: string, code: NoiseCode): void {
  const i = lasting.findIndex((n) => n.by === by && n.code === code)
  if (i >= 0) removeAt(lasting, i)
}

/**
 * FUN_005d8cd0, once a tick, after everyone has acted: the noises made in this tick stay for the
 * next one and the older ones go. So whoever listens once a tick hears each noise whatever its
 * turn: once if its turn was before the noise, twice if it was after. From the last to the first,
 * and the last one takes the place of the one that goes, which is the order the next tick hears
 * them in.
 */
export function ageNoises(noises: OneShotNoise[]): void {
  for (let i = noises.length - 1; i >= 0; i--) if (++noises[i]!.age > 1) removeAt(noises, i)
}

/** What an ear goes through (FUN_005d9d20): the ones made once, then the ones that last. */
export function heardNoises(w: {
  readonly noises: readonly OneShotNoise[]
  readonly lastingNoises: readonly Noise[]
}): readonly Noise[] {
  return [...w.noises, ...w.lastingNoises]
}

function removeAt<T>(list: T[], i: number): void {
  const last = list.pop()!
  if (i < list.length) list[i] = last
}
