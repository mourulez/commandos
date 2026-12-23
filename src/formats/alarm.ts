// What the MIS says of the general alarm (docs/motor/alarma.md): the sensors that send a code to the
// mission, and who is given which codes.

import { missionPhase, type MissionEntity } from './entities.ts'
import { misCode, misGet, sameKey, type MisList, type MisValue } from './mis.ts'

/** A zone's sensor (a record of ClassGestorPorZonas): an area of the SEC and the code it sends. */
export interface ZoneSensor {
  /** `.ZONA`: the area's name. */
  zone: string
  /** `.MENSAJE`. */
  code: string
}

/** `entities.json`'s `sensors`: the mission's sensors of noises and of explosions, by zone. */
export interface MissionSensors {
  sounds: ZoneSensor[]
  explosions: ZoneSensor[]
}

/** A macro's hole nobody fills (`$Reactividades`) is empty. */
const isWord = (v: unknown): v is string | number =>
  typeof v === 'number' || (typeof v === 'string' && v !== '' && !v.startsWith('$'))

/** One word or a list of them (FUN_005be3d0 looks for the code in either). */
const wordsOf = (v: MisValue | null | undefined): string[] =>
  (Array.isArray(v) ? v : [v]).filter(isWord).map(String)

/**
 * `.SENSORES_SND_ZONA` and `.SENSORES_EXP_ZONA` (FUN_0060fb90), in their order; the first list of
 * each, if there are two (MAPA0013, MAPA0018; INFERRED, as every key read once). `.RANGO` is not
 * here: only the game's editor writes it, and the game itself never reads it. `.UMENSAJE`, the code
 * as a number, is in no mission.
 */
export function resolveSensors(tree: MisList): MissionSensors {
  const phase = missionPhase(tree) ?? []
  const read = (key: string): ZoneSensor[] => {
    const list = misGet(phase, key)
    return (Array.isArray(list) ? list : []).flatMap((entry) => {
      if (!Array.isArray(entry)) return []
      const zone = misGet(entry, 'ZONA')
      const code = misCode(entry, 'MENSAJE')
      return isWord(zone) && code ? [{ zone: String(zone), code }] : []
    })
  }
  return { sounds: read('SENSORES_SND_ZONA'), explosions: read('SENSORES_EXP_ZONA') }
}

/**
 * An element that sends a code by itself: `noise`, acSensorSonido (`.EVENT`), with each noise of
 * danger it hears; `help`, acBuscaAyuda (`.EVENTO`), once, with the first one or when it sees a
 * commando.
 */
export interface EntitySensor {
  kind: 'noise' | 'help'
  code: string
}

/** The element's acSensorSonido and acBuscaAyuda (FUN_00529ec0, FUN_004e9170) with a code. */
export function entitySensors(entity: MissionEntity): EntitySensor[] {
  return entity.actions.flatMap(({ name, params }): EntitySensor[] => {
    const kind = sameKey(name, 'acSensorSonido')
      ? 'noise'
      : sameKey(name, 'acBuscaAyuda')
        ? 'help'
        : null
    const code = kind && misCode(params, kind === 'noise' ? 'EVENT' : 'EVENTO')
    return kind && code ? [{ kind, code }] : []
  })
}

/** The element's `.REACTIVIDADES`: the codes it is told of (MSGA_TRIGGER_REACT). */
export const entityReactivities = (entity: MissionEntity): string[] =>
  wordsOf(misGet(entity.tree, 'REACTIVIDADES'))

/**
 * The codes a patrol is told of: `.EXITHOME_EVENTS` (MSGA_ORDEN_PATROL_EXIT) and `.REACT_EVENTS`
 * (MSGA_TRIGGER_REACT). `entity` is any of its members: they keep the patrol's whole entry.
 */
export const patrolEvents = (entity: MissionEntity): { exitHome: string[]; react: string[] } => ({
  exitHome: wordsOf(misGet(entity.tree, 'EXITHOME_EVENTS')),
  react: wordsOf(misGet(entity.tree, 'REACT_EVENTS')),
})

/**
 * acPatrulla's `.ESPERAEVENTO` other than 0 (FUN_005172a0): it does not set off until a code names
 * one of its routes.
 */
export function waitsForEvent(entity: MissionEntity): boolean {
  const patrol = entity.actions.find((a) => sameKey(a.name, 'acPatrulla'))
  const value = patrol && misGet(patrol.params, 'ESPERAEVENTO')
  return typeof value === 'number' && Math.trunc(value) !== 0
}
