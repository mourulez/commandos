// MIS: mission description. Nested `.KEY value` / `.KEY [ … ]` syntax, `#` comments.
// The parser is generic: it does not know any key, it only builds the tree.

import { FormatError } from './text.ts'

/** A value: number, bare word, quoted string or list. Lists mix keyed entries and plain values. */
export type MisValue = number | string | MisList
export type MisList = MisItem[]
export type MisItem = MisValue | MisEntry

/** `.KEY value`. `value` is null when the key is followed by another key, `]` or the end. */
export interface MisEntry {
  key: string
  value: MisValue | null
}

type Token =
  | { kind: 'open'; line: number }
  | { kind: 'close'; line: number }
  | { kind: 'key'; text: string; line: number }
  | { kind: 'word'; text: string; line: number }
  | { kind: 'string'; text: string; line: number }

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  let line = 1
  while (i < text.length) {
    const c = text[i]!
    if (c === '\n') {
      line++
      i++
    } else if (/\s/.test(c)) {
      i++
    } else if (c === '#') {
      while (i < text.length && text[i] !== '\n') i++
    } else if (c === '[') {
      tokens.push({ kind: 'open', line })
      i++
    } else if (c === ']') {
      tokens.push({ kind: 'close', line })
      i++
    } else if (c === '"') {
      const end = text.indexOf('"', i + 1)
      if (end < 0) throw new FormatError('MIS', 'unterminated string', line)
      tokens.push({ kind: 'string', text: text.slice(i + 1, end), line })
      i = end + 1
    } else {
      let end = i
      while (end < text.length && !/[\s[\]"#]/.test(text[end]!)) end++
      const word = text.slice(i, end)
      // A key is a dot followed by a letter or underscore, so `.5` stays a number.
      if (/^\.[A-Za-z_]/.test(word)) tokens.push({ kind: 'key', text: word.slice(1), line })
      else tokens.push({ kind: 'word', text: word, line })
      i = end
    }
  }
  return tokens
}

/** Numbers only when the text round-trips, so ids like `0001` or `1.50` stay strings. */
function wordValue(word: string): number | string {
  const n = Number(word)
  return word !== '' && Number.isFinite(n) && String(n) === word ? n : word
}

/** Parses a MIS file into a generic tree: the top level is a list, like the inside of `[ … ]`. */
export function parseMis(text: string): MisList {
  const tokens = tokenize(text)
  let pos = 0

  function parseValue(): MisValue | null {
    const token = tokens[pos]
    if (!token || token.kind === 'close' || token.kind === 'key') return null
    pos++
    if (token.kind === 'open') return parseList(token.line)
    if (token.kind === 'string') return token.text
    return wordValue(token.text)
  }

  function parseList(openedAt: number | null): MisList {
    const items: MisList = []
    for (;;) {
      const token = tokens[pos]
      if (!token) {
        if (openedAt !== null) throw new FormatError('MIS', "'[' is never closed", openedAt)
        return items
      }
      if (token.kind === 'close') {
        if (openedAt === null) throw new FormatError('MIS', "unexpected ']'", token.line)
        pos++
        return items
      }
      if (token.kind === 'key') {
        pos++
        items.push({ key: token.text, value: parseValue() })
      } else {
        items.push(parseValue()!)
      }
    }
  }

  return parseList(null)
}

export function isMisEntry(item: MisItem): item is MisEntry {
  return typeof item === 'object' && !Array.isArray(item)
}

/** Keys do not distinguish case: the game writes both `.ANGULO` and `.Angulo`. */
export function sameKey(a: string, b: string): boolean {
  return a.toUpperCase() === b.toUpperCase()
}

/** First value for `key` (any case) in a list, or undefined if the key is not there. */
export function misGet(list: MisList, key: string): MisValue | null | undefined {
  for (const item of list) {
    if (isMisEntry(item) && sameKey(item.key, key)) return item.value
  }
  return undefined
}

/**
 * A code of four letters (`.EVENTO REXT`): an event of the mission, a sound. The game packs it in a
 * number, and with any other length it is 0, none (FUN_00577520): so is a macro's `$Evento` with no
 * value.
 */
export function misCode(list: MisList, key: string): string | null {
  const v = misGet(list, key)
  const text = typeof v === 'string' || typeof v === 'number' ? String(v) : ''
  return text.length === 4 ? text : null
}

/** Every value for `key` (any case) in a list, in order. */
export function misGetAll(list: MisList, key: string): (MisValue | null)[] {
  return list
    .filter((item): item is MisEntry => isMisEntry(item) && sameKey(item.key, key))
    .map((e) => e.value)
}

/** Follows a chain of keys through nested lists. */
export function misPath(list: MisList, keys: readonly string[]): MisValue | null | undefined {
  let current: MisValue | null | undefined = list
  for (const key of keys) {
    if (!Array.isArray(current)) return undefined
    current = misGet(current, key)
  }
  return current
}

/**
 * The `.FASExxxx [ … ]` block that wraps the mission: the first top-level `FASExxxx` key (it is
 * `.FASE0000` also in the tutorial's MAPA9999).
 */
function phaseBlock(tree: MisList): MisEntry & { value: MisList } {
  const phaseEntry = tree.find(
    (item): item is MisEntry => isMisEntry(item) && /^FASE\d+$/i.test(item.key),
  )
  if (!phaseEntry || !Array.isArray(phaseEntry.value)) {
    throw new FormatError('MIS', 'no .FASExxxx [ … ] block')
  }
  return phaseEntry as MisEntry & { value: MisList }
}

/** Files that `.DATOSFICHEROSMISION` links to (names as written, e.g. `MAPA0000.VOL`). */
export interface MissionFiles {
  /** The `.FASExxxx` key that wraps the mission. */
  phase: string
  volumes?: string
  sectors?: string
  staticDynamic?: string
  texts?: string
  introScript?: string
  tooltips?: string
  /** WAD with the map graphics, without extension (e.g. `FASE0000`). */
  wadMap: string
  /** True when the MIS has no `.WADMAP` and `wadMap` is our assumption. */
  wadMapIsDefault: boolean
}

/**
 * Reads the file links of a mission. `mapNumber` is the 4-digit number of the MIS
 * (`0000` for MAPA0000.MIS). ASSUMPTION: without `.WADMAP` the graphics are `FASE` + that number.
 */
export function resolveMissionFiles(tree: MisList, mapNumber: string): MissionFiles {
  const phaseEntry = phaseBlock(tree)
  const files = misGet(phaseEntry.value, 'DATOSFICHEROSMISION')
  if (!Array.isArray(files)) throw new FormatError('MIS', 'no .DATOSFICHEROSMISION [ … ] block')

  const str = (key: string) => {
    const value = misGet(files, key)
    return value === undefined || value === null || Array.isArray(value) ? undefined : String(value)
  }
  const wadMap = str('WADMAP')
  return {
    phase: phaseEntry.key,
    volumes: str('VOLUMENES'),
    sectors: str('SECTORES'),
    staticDynamic: str('ESTATICODINAMICOS'),
    texts: str('TEXTOSMISSION'),
    introScript: str('INTROSCRIPT'),
    tooltips: str('BOXTOOLTIP'),
    wadMap: wadMap ?? `FASE${mapNumber}`,
    wadMapIsDefault: wadMap === undefined,
  }
}

/** `.BRIEFING [ .TEXTOS MBnn.STR ]`: the notebook's texts of the mission, or null. */
export function resolveBriefingTexts(tree: MisList): string | null {
  const value = misPath(phaseBlock(tree).value, ['BRIEFING', 'TEXTOS'])
  return typeof value === 'string' ? value : null
}

/**
 * The names of the mission's objectives, `.INTENDENCIAINFO [ .OBJETIVOS [ [ .OBJETIVO name ] … ] ]`,
 * in order. Some missions have none.
 */
export function resolveObjectives(tree: MisList): string[] {
  const list = misPath(phaseBlock(tree).value, ['INTENDENCIAINFO', 'OBJETIVOS'])
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => {
    const name = Array.isArray(entry) ? misGet(entry, 'OBJETIVO') : undefined
    return typeof name === 'string' || typeof name === 'number' ? [String(name)] : []
  })
}

/**
 * `.WATER [ … ]`: the animated sea. Only these four keys matter in the game (FUN_005ff310); `.BMP`
 * and `.BMPSRC` are read by the editor alone and name no file in the data.
 */
export interface MissionWater {
  /** `.BMPDST`: the map texture the game redraws in place every tick (`MAR0DST.BMP`). */
  texture: string
  /** `.VELINC`: drift of the texture, map pixels per tick. */
  velInc: number
  /** `.ANGINC`: direction of the drift, degrees. */
  angInc: number
  /** `.SININC`: how much the ripple's phase advances per tick (an integer). */
  sinInc: number
}

/**
 * Reads the mission's `.WATER` block, or null if it has none (or no `.BMPDST`). A missing number
 * is 0 (ASSUMPTION: not checked how the game's reader fills an absent key).
 */
export function resolveWater(tree: MisList): MissionWater | null {
  const water = misGet(phaseBlock(tree).value, 'WATER')
  if (!Array.isArray(water)) return null
  const texture = misGet(water, 'BMPDST')
  if (typeof texture !== 'string' && typeof texture !== 'number') return null
  const num = (key: string) => {
    const value = Number(misGet(water, key) ?? 0)
    return Number.isFinite(value) ? value : 0
  }
  return {
    texture: String(texture),
    velInc: num('VELINC'),
    angInc: num('ANGINC'),
    // Read as a `long` (the game writes it back with `.SININC %ld`).
    sinInc: Math.trunc(num('SININC')),
  }
}

/**
 * The houses the game makes destructible from the mission's header (FUN_005ad030, read when the
 * mission loads; docs/motor/explosiones.md):
 * - `.AUTOEXPCASAS [ [ .MAP name .TILES [ from to … ] ] … ]`: the VOL polygon `name` and the ones
 *   whose name starts with it are a house, with those tile pairs (FUN_0056e4c0 keeps the name and
 *   the pairs as text);
 * - `.CASASFUERTES [ [ .MAP prefix ] … ]`: the strong houses, which only a bomb destroys
 *   (FUN_0056e530, FUN_0056e0f0).
 */
export interface MissionHouseExplosions {
  auto: { map: string; tiles: string[] }[]
  strong: string[]
}

export function resolveHouseExplosions(tree: MisList): MissionHouseExplosions {
  const phase = phaseBlock(tree).value
  const entries = (key: string): MisList[] => {
    const list = misGet(phase, key)
    return Array.isArray(list) ? list.filter((e): e is MisList => Array.isArray(e)) : []
  }
  const name = (entry: MisList) => {
    const value = misGet(entry, 'MAP')
    return typeof value === 'string' || typeof value === 'number' ? String(value) : null
  }
  return {
    auto: entries('AUTOEXPCASAS').flatMap((entry) => {
      const map = name(entry)
      if (map === null) return []
      const tiles = misGet(entry, 'TILES')
      return [
        {
          map,
          tiles: Array.isArray(tiles)
            ? tiles.flatMap((t) =>
                typeof t === 'string' || typeof t === 'number' ? [String(t)] : [],
              )
            : [],
        },
      ]
    }),
    strong: entries('CASASFUERTES').flatMap((entry) => {
      const map = name(entry)
      return map === null ? [] : [map]
    }),
  }
}
