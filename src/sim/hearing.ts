// Who hears a noise (ClassOido01, vtable 0x6f5bec; docs/motor/ruidos-eventos.md): the table of
// radii and the test of the ear (FUN_005d9d20, with FUN_005d9a00 for the noises made once and
// FUN_005d9ae0 for the ones that last). Pure: the world gives it who listens and what sounds.

import type { Noise, NoiseCode } from './noise'

/** How far each code is heard: the table at `0x7712e0`. */
export const NOISE_RADIUS: Readonly<Record<NoiseCode, number>> = {
  MXPL: 0,
  ALTO: 80,
  DETE: 80,
  ATAK: 80,
  PING: 125,
  VMUE: 150,
  QIEN: 150,
  ALRM: 300,
  ESPI: 300,
  SOLD: 300,
  LADR: 300,
  CLXN: 300,
  DCOY: 300,
  TKTK: 300,
  CLBA: 300,
  FTRN: 300,
  DIS1: 400,
  FUSL: 400,
  MET0: 400,
  MET1: 500,
  METL: 500,
  METT: 500,
  PIPA: 600,
  SIRN: 800,
  TELF: 800,
  XGRA: 1200,
  TNKS: 1200,
  XPLO: 1200,
}

/** Who listens: a character with an ear, where it stands. */
export interface Listener {
  readonly id: string
  readonly x: number
  readonly y: number
}

/**
 * Whether the listener hears the noise: not its own, and nearer than its code's radius in plan,
 * strictly (the distance² under the radius²). Neither the height nor the walls count.
 */
export function canHear(listener: Listener, noise: Noise): boolean {
  if (noise.by === listener.id) return false
  const radius = NOISE_RADIUS[noise.code]
  return (noise.at[0] - listener.x) ** 2 + (noise.at[1] - listener.y) ** 2 < radius * radius
}

/**
 * What the listener hears of the noises, in their order: each one a copy, as it is now. The
 * same code twice if there are two noises of it.
 */
export function hear(listener: Listener, noises: readonly Noise[]): Noise[] {
  return noises
    .filter((noise) => canHear(listener, noise))
    .map(({ kind, code, by, at, sector }) => ({
      kind,
      code,
      by,
      at: [at[0], at[1], at[2]],
      sector,
    }))
}
