// MAC: entity template (`DATOS/MISIONES/<NAME>.MAC`). Same syntax as the MIS, plus
// `.VARIABLES [ … ]` and `$Name` placeholders that the MIS entry fills in.
// See docs/formatos/mac.md.

import { isMisEntry, parseMis, sameKey, type MisEntry, type MisList, type MisValue } from './mis.ts'

/** A declared variable: `GGrafico.ALEMAN2` → type `G`, name `Grafico`, default `ALEMAN2`. */
export interface MacVariable {
  /** As written, e.g. `GGrafico.ALEMAN2`. */
  raw: string
  /** First letter: C string, G graphic, A action, N, X, T, I… */
  type: string
  name: string
  /** Value after the dot, or null if there is none. */
  defaultValue: number | string | null
}

export interface MacFile {
  variables: MacVariable[]
  /** The template without its `.VARIABLES` entry. */
  body: MisList
}

/** Numbers only when the text round-trips, as in the MIS parser. */
function wordValue(word: string): number | string {
  const n = Number(word)
  return word !== '' && Number.isFinite(n) && String(n) === word ? n : word
}

export function parseMacVariable(raw: string): MacVariable {
  const dot = raw.indexOf('.')
  const head = dot < 0 ? raw : raw.slice(0, dot)
  const tail = dot < 0 ? null : raw.slice(dot + 1)
  return {
    raw,
    type: head.slice(0, 1),
    name: head.slice(1),
    defaultValue: tail === null || tail === '' ? null : wordValue(tail),
  }
}

export function parseMac(text: string): MacFile {
  const tree = parseMis(text)
  const variables: MacVariable[] = []
  const body: MisList = []
  for (const item of tree) {
    if (isMisEntry(item) && sameKey(item.key, 'VARIABLES')) {
      const list = Array.isArray(item.value) ? item.value : item.value === null ? [] : [item.value]
      for (const v of list) {
        if (typeof v === 'string' || typeof v === 'number')
          variables.push(parseMacVariable(String(v)))
      }
    } else {
      body.push(item)
    }
  }
  return { variables, body }
}

/**
 * Finds the declared variable for `$name`. Some declarations have no type letter
 * (`INTERVALOSND.30` in SEGNUELO.MAC), so the whole head is tried as well as the name.
 */
function findVariable(variables: readonly MacVariable[], name: string): MacVariable | undefined {
  return (
    variables.find((v) => sameKey(v.name, name)) ??
    variables.find((v) => sameKey(v.type + v.name, name))
  )
}

export interface MacroExpansion {
  /** The template with its variables replaced, merged with the MIS entry (the MIS wins). */
  tree: MisList
  /** `$Name` placeholders with no value in the entry and no default. Left as written. */
  unresolved: string[]
}

/**
 * Expands a macro for one MIS entry.
 *
 * - `$Name` takes the entry's `.Name` value (any case); if the entry has none, the variable's
 *   default. With neither it stays as `$Name` and is reported in `unresolved`.
 * - A `$Name` that stands as an item of a list and resolves to a list is spliced into it, so
 *   `[ $AcPatrulla [ .CARISMA 200 ] ]` with `.AcPatrulla [ acPatrulla [ … ] ]` reads
 *   `[ acPatrulla [ … ] [ .CARISMA 200 ] ]`. As the value of a key it is kept as a list.
 * - The entry's keys are then merged in: same key (any case) replaces the template's value,
 *   new keys are appended. Keys that only fill a declared variable (`.Grafico ALEMAN2`) are
 *   consumed by the substitution and not merged. `.CLASS MACRO` and `.MACRO` only say that
 *   the entry is a macro: the template's own `.CLASS`, if any, is kept.
 */
export function expandMacro(mac: MacFile, entry: MisList): MacroExpansion {
  const unresolved = new Set<string>()

  const lookup = (name: string): MisValue | undefined => {
    const fromEntry = entry.find(
      (item): item is MisEntry => isMisEntry(item) && sameKey(item.key, name),
    )
    if (fromEntry && fromEntry.value !== null) return fromEntry.value
    return findVariable(mac.variables, name)?.defaultValue ?? undefined
  }

  const substituteValue = (value: MisValue): MisValue => {
    if (Array.isArray(value)) return substituteList(value)
    if (typeof value === 'string' && value.startsWith('$')) {
      const resolved = lookup(value.slice(1))
      if (resolved === undefined) {
        unresolved.add(value)
        return value
      }
      return resolved
    }
    return value
  }

  const substituteList = (list: MisList): MisList => {
    const out: MisList = []
    for (const item of list) {
      if (isMisEntry(item)) {
        out.push({ key: item.key, value: item.value === null ? null : substituteValue(item.value) })
      } else if (typeof item === 'string' && item.startsWith('$')) {
        const resolved = substituteValue(item)
        if (Array.isArray(resolved)) out.push(...resolved)
        else out.push(resolved)
      } else {
        out.push(substituteValue(item))
      }
    }
    return out
  }

  const tree = substituteList(mac.body)

  const isVariableKey = (key: string) => findVariable(mac.variables, key) !== undefined
  for (const item of entry) {
    if (!isMisEntry(item)) continue
    if (isVariableKey(item.key)) continue
    if (sameKey(item.key, 'CLASS') && tree.some((t) => isMisEntry(t) && sameKey(t.key, 'CLASS')))
      continue
    const index = tree.findIndex((t) => isMisEntry(t) && sameKey(t.key, item.key))
    if (index >= 0) tree[index] = { key: (tree[index] as MisEntry).key, value: item.value }
    else tree.push(item)
  }

  return { tree, unresolved: [...unresolved].sort() }
}
