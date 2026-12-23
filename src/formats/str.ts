// STR: the game's text tables. Latin-1, one entry per line: a code of four characters, a space
// and the text, where a literal `\n` is a line break (docs/formatos/str.md).

import { FormatError, splitLines } from './text.ts'

export interface StrEntry {
  code: string
  /** '' for a line with a code and nothing else. */
  text: string
}

/** Every line of an STR file, in order. Blank lines are skipped. */
export function parseStr(text: string): StrEntry[] {
  const entries: StrEntry[] = []
  splitLines(text).forEach((line, index) => {
    if (line.trim() === '') return
    const match = /^(\S{4})(?:[ \t](.*))?$/.exec(line)
    if (!match)
      throw new FormatError('STR', `expected a code of 4 characters: "${line}"`, index + 1)
    entries.push({ code: match[1]!, text: (match[2] ?? '').trimEnd().replace(/\\n/g, '\n') })
  })
  return entries
}

/** The entries by their code. Throws if a code is there twice. */
export function strTable(entries: readonly StrEntry[]): Map<string, string> {
  const table = new Map<string, string>()
  for (const { code, text } of entries) {
    if (table.has(code)) throw new FormatError('STR', `code ${code} is there twice`)
    table.set(code, text)
  }
  return table
}

/** What `MBnn.STR` holds: the notebook's page of a mission. Null when the file lacks it. */
export interface MissionNotes {
  title: string | null
  date: string | null
  place: string | null
  /** The hints, one per paragraph, without their leading dash. */
  hints: string[]
  /** Codes that are neither a numbered line nor `TITL`, `DATE` or `PLAC`. */
  unknown: string[]
}

/**
 * Reads `MBnn.STR`. The numbered lines are the hints, wrapped by hand to the width of the notebook:
 * an empty line, or one that starts with a dash, begins another hint. `%k` ends them.
 */
export function readMissionNotes(entries: readonly StrEntry[]): MissionNotes {
  const notes: MissionNotes = { title: null, date: null, place: null, hints: [], unknown: [] }
  let lines: string[] = []
  const close = () => {
    if (lines.length > 0) notes.hints.push(lines.join(' ').replace(/^-\s*/, ''))
    lines = []
  }
  let ended = false
  for (const { code, text } of entries) {
    if (code === 'TITL') notes.title = text.trim() || null
    else if (code === 'DATE') notes.date = text.trim() || null
    else if (code === 'PLAC') notes.place = text.trim() || null
    else if (!/^\d{4}$/.test(code)) notes.unknown.push(code)
    else if (!ended) {
      const line = text.trim()
      if (line.startsWith('%k')) ended = true
      if (ended || line === '' || line.startsWith('-')) close()
      if (!ended && line !== '') lines.push(line)
    }
  }
  close()
  return notes
}

/** `texts.json` of a converted mission (pnpm convert:mission): what the player reads about it. */
export interface MissionTexts {
  title: string
  date: string
  place: string
  hints: string[]
  /**
   * In the MIS's order, with the name of its `.OBJETIVO`; a null `id` is a phrase of ours for a
   * mission whose MIS has no `.OBJETIVOS`. A null `text` is a phrase not written yet, only in a
   * mission that is not playable yet.
   */
  objectives: { id: string | null; text: string | null }[]
  /** Null when the mission has no escape, or its phrases are not written yet. */
  escape: string | null
  /** End-of-mission messages by their code: the mission's own go before the common ones. */
  messages: { own: Record<string, string>; common: Record<string, string> }
}
