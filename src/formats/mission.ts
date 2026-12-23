// What a mission asks for, from `.INTENDENCIA` and `.INTENDENCIAINFO` of its MIS: the objectives,
// the vehicle to escape in, where to, and the time the score is measured against. The world looks
// their names up (src/sim/world/mission.ts). docs/motor/mision.md §1.

import { missionPhase } from './entities.ts'
import { misCode, misGet, type MisList, type MisValue } from './mis.ts'

/** An objective (`.OBJETIVO`) and what sounds when it is met (no mission of the data gives any). */
export interface MissionObjective {
  /** Of an element of the MIS, or of a house of the VOL. */
  name: string
  /** `.SOUNDID`: a code of four letters. Null: nothing sounds. */
  sound: string | null
  /** `.VOLUMEN`; 0 without it (INFERRED). */
  volume: number
  /** `.POSICION`: where it sounds. Null, with no place: it is not there, or it is 0 0 0. */
  at: [number, number, number] | null
}

export interface MissionGoals {
  /** `.INTENDENCIA`: the number of the mission's own rules (`src/sim/missions/`); null: none. */
  script: number | null
  objectives: MissionObjective[]
  /** `VEHICULOHUIDA`: the vehicles to escape in. Only the first one is got into. */
  vehicles: string[]
  /** `PUNTOHUIDA`: a point of the sector they escape through. Null: anywhere. */
  exit: [number, number] | null
  /** `PUNTUACIONES [ .PAR_TICKS n ]`: the reference time, in ticks. */
  parTicks: number
}

/** `PAR_TICKS` without one. */
export const DEFAULT_PAR_TICKS = 3000

/** The names are compared up to here (FUN_005ca5e0). */
const NAME_LENGTH = 31

const nameOf = (v: MisValue | null | undefined): string[] =>
  typeof v === 'string' || typeof v === 'number' ? [String(v).slice(0, NAME_LENGTH)] : []

const listOf = (v: MisValue | null | undefined): MisList => (Array.isArray(v) ? v : [])

const isPoint = (v: MisList, length: number) =>
  v.length === length && v.every((n) => typeof n === 'number')

/**
 * Reads them (FUN_004696e0). Of two `.INTENDENCIAINFO` (MAPA0011, MAPA0013) the first one counts.
 * `EXITPOINTS` is not here: it is the patrols' (§1.2), nobody escapes through them.
 */
export function resolveMissionGoals(tree: MisList): MissionGoals {
  const phase = missionPhase(tree) ?? []
  const script = misGet(phase, 'INTENDENCIA')
  const info = listOf(misGet(phase, 'INTENDENCIAINFO'))
  const vehicles = misGet(info, 'VEHICULOHUIDA')
  const exit = listOf(misGet(info, 'PUNTOHUIDA'))
  const par = misGet(listOf(misGet(info, 'PUNTUACIONES')), 'PAR_TICKS')
  return {
    script: typeof script === 'number' ? script : null,
    objectives: listOf(misGet(info, 'OBJETIVOS')).flatMap((entry) => {
      if (!Array.isArray(entry)) return []
      const volume = misGet(entry, 'VOLUMEN')
      const at = listOf(misGet(entry, 'POSICION'))
      return nameOf(misGet(entry, 'OBJETIVO')).map((name) => ({
        name,
        sound: misCode(entry, 'SOUNDID'),
        volume: typeof volume === 'number' ? volume : 0,
        at: isPoint(at, 3) && at.some((n) => n !== 0) ? (at as [number, number, number]) : null,
      }))
    }),
    vehicles: Array.isArray(vehicles)
      ? vehicles.flatMap((v) => nameOf(v as MisValue))
      : nameOf(vehicles),
    exit: isPoint(exit, 2) ? (exit as [number, number]) : null,
    parTicks: typeof par === 'number' ? par : DEFAULT_PAR_TICKS,
  }
}
