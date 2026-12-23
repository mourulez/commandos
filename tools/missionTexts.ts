// The texts of a mission (texts.json): the notebook's page (MBnn.STR), the end messages of the
// mission and the common ones (GLOBAL.STR) and the objectives written by hand (objectives-es.json).

import { readMissionNotes, strTable, type MissionTexts, type StrEntry } from '../src/formats/str.ts'

/** A mission in objectives-es.json. */
export interface ObjectivesEntry {
  /** A phrase for each `.OBJETIVO` of the MIS, by its name. */
  objectives?: Record<string, string>
  /** Only for a mission whose MIS has no `.OBJETIVOS`: phrases tied to no name. */
  loose?: string[]
  /** Null when the mission has no escape: it has to be said. */
  escape: string | null
}

export type ObjectivesFile = Record<string, ObjectivesEntry>

/**
 * The codes of GLOBAL.STR that tell how a mission ends, and the title of the screen that shows
 * them (`GOVE`). Which end of the game shows each one is
 * not decided here (FLU-01).
 */
export const COMMON_MESSAGES = [
  'ALMU',
  'ALOL',
  'GOVE',
  'IAMU',
  'IASM',
  'IDBO',
  'IDLO',
  'IDPL',
  'IND1',
  'IND2',
  'IND3',
  'INTE',
  'IOK1',
  'IOK2',
  'NOES',
  'NOOB',
  'NOOK',
  'NOVE',
]

/** The warning for a mission with no entry in objectives-es.json, which converts anyway. */
export function missingText(id: string, names: readonly string[]): string {
  const objectives = names.length > 0 ? `no phrase for ${names.join(', ')}` : 'no phrases'
  return `MISSING TEXT: mission ${id} has no entry in tools/objectives-es.json: ${objectives}; no escape phrase`
}

/**
 * The objectives and the escape of mission `id`. Without an entry, the phrases are null: the
 * mission is only converted to try it. With one, throws if it does not match the MIS's names.
 */
export function missionObjectives(
  id: string,
  names: readonly string[],
  entry: ObjectivesEntry | undefined,
): Pick<MissionTexts, 'objectives' | 'escape'> {
  if (!entry) return { objectives: names.map((name) => ({ id: name, text: null })), escape: null }
  const phrases = entry.objectives ?? {}
  const loose = entry.loose ?? []
  const written = (text: unknown) => typeof text === 'string' && text.trim() !== ''
  const problems: string[] = []

  const missing = names.filter((name) => !written(phrases[name]))
  if (missing.length > 0) problems.push(`no phrase for ${missing.join(', ')}`)
  const extra = Object.keys(phrases).filter((name) => !names.includes(name))
  if (extra.length > 0) problems.push(`not an .OBJETIVO of the MIS: ${extra.join(', ')}`)
  if (loose.length > 0 && names.length > 0)
    problems.push('loose phrases are only for a MIS without .OBJETIVOS')
  if (!loose.every(written)) problems.push('empty loose phrase')
  if (entry.escape !== null && !written(entry.escape))
    problems.push('no escape phrase (null if the mission has no escape)')
  if (problems.length > 0)
    throw new Error(`tools/objectives-es.json, mission ${id}: ${problems.join('; ')}`)

  return {
    objectives: [
      ...names.map((name) => ({ id: name, text: phrases[name]! })),
      ...loose.map((text) => ({ id: null, text })),
    ],
    escape: entry.escape,
  }
}

/**
 * Puts texts.json together. `notes` is MBnn.STR, `own` MAPAnnnn.STR (empty when the MIS links
 * none) and `global` GLOBAL.STR.
 */
export function missionTexts(
  id: string,
  sources: {
    notes: readonly StrEntry[]
    own: readonly StrEntry[]
    global: readonly StrEntry[]
    objectives: readonly string[]
    entry: ObjectivesEntry | undefined
  },
): MissionTexts {
  const notes = readMissionNotes(sources.notes)
  const { title, date, place, hints, unknown } = notes
  if (title === null || date === null || place === null)
    throw new Error(`mission ${id}: its MB file lacks TITL, DATE or PLAC`)
  if (unknown.length > 0)
    throw new Error(`mission ${id}: unknown codes in its MB file: ${unknown.join(', ')}`)

  const global = strTable(sources.global)
  const common: Record<string, string> = {}
  for (const code of COMMON_MESSAGES) {
    const text = global.get(code)
    if (text === undefined) throw new Error(`GLOBAL.STR has no ${code}`)
    common[code] = text
  }

  return {
    title,
    date,
    place,
    hints,
    ...missionObjectives(id, sources.objectives, sources.entry),
    messages: { own: Object.fromEntries(strTable(sources.own)), common },
  }
}
