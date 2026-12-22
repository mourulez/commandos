// The pieces a save is written with: how each type of the simulation turns into JSON and back, and
// what is not saved because it comes with the mission or is worked out again. The types of every
// field have to be given one by one, so that a new field does not compile until somebody says
// what a save does with it. See docs/motor/guardado.md.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type JsonObject = { [key: string]: Json }

/**
 * A save that cannot be restored: written by another version of the format, broken, or of another
 * mission (or of this one, converted with other data).
 */
export class SaveError extends Error {
  constructor(
    readonly reason: 'version' | 'damaged' | 'mission',
    message: string,
  ) {
    super(message)
    this.name = 'SaveError'
  }
}

export const damaged = (at: string, what: string) =>
  new SaveError('damaged', `The save is damaged: ${at} ${what}`)
export const otherMission = (at: string, what: string) =>
  new SaveError('mission', `The save is of another mission: ${at} ${what}`)

/** What is left to do once the whole save has been read: nothing changes the world before. */
export type Later = (() => void)[]

export interface Codec<T> {
  readonly dump: (value: Readonly<T>, at: string) => Json
  /**
   * The value the JSON stands for. `fresh` is the one the new world has there: a codec that keeps
   * that same object (`part`) returns it, and leaves its changes in `later`.
   */
  readonly load: (json: Json, at: string, fresh: Readonly<T> | undefined, later: Later) => T
}

/** Not saved: it comes with the mission's data, and a new world has it already. */
export const MISSION = 'mission'
/** Not saved: worked out again from the rest, at the restore or when it is needed. */
export const REBUILT = 'rebuilt'

type FunctionKeys<T> = {
  [K in keyof T]-?: T[K] extends (...args: never[]) => unknown ? K : never
}[keyof T]

/** Every field of `T`, saved. */
type Fields<T> = { readonly [K in keyof T]-?: Codec<T[K]> }
/** Every field of `T`, saved or not; its methods need not be there. */
type PartFields<T> = {
  readonly [K in Exclude<keyof T, FunctionKeys<T>>]-?: Codec<T[K]> | typeof MISSION | typeof REBUILT
} & { readonly [K in FunctionKeys<T>]?: typeof MISSION }

const isObject = (json: Json): json is JsonObject =>
  typeof json === 'object' && json !== null && !Array.isArray(json)

const hasOwn = (o: object, name: string) => Object.prototype.hasOwnProperty.call(o, name)

/** The numbers JSON has no way to write. */
const ODD_NUMBERS: readonly number[] = [NaN, Infinity, -Infinity, -0]
const oddName = (n: number) => (Object.is(n, -0) ? '-0' : String(n))

export const num: Codec<number> = {
  dump: (n) => (Number.isFinite(n) && !Object.is(n, -0) ? n : oddName(n)),
  load: (json, at) => {
    if (typeof json === 'number') return json
    const odd = ODD_NUMBERS.find((n) => oddName(n) === json)
    if (odd === undefined) throw damaged(at, 'is not a number')
    return odd
  },
}

export const text: Codec<string> = {
  dump: (s) => s,
  load: (json, at) => {
    if (typeof json !== 'string') throw damaged(at, 'is not a text')
    return json
  },
}

export const flag: Codec<boolean> = {
  dump: (b) => b,
  load: (json, at) => {
    if (typeof json !== 'boolean') throw damaged(at, 'is not true or false')
    return json
  },
}

/** One of these texts or numbers. */
export function oneOf<const V extends string | number>(...values: readonly V[]): Codec<V> {
  return {
    dump: (v) => v as V,
    load: (json, at) => {
      const value = values.find((v) => v === json)
      if (value === undefined) throw damaged(at, `is none of ${values.join(', ')}`)
      return value
    },
  }
}

export function orNull<T>(codec: Codec<T>): Codec<T | null> {
  return {
    dump: (value, at) => (value === null ? null : codec.dump(value as Readonly<T>, at)),
    load: (json, at, fresh, later) =>
      json === null
        ? null
        : codec.load(json, at, (fresh as Readonly<T> | null | undefined) ?? undefined, later),
  }
}

/** A field that may not be there: it is not in the JSON either. */
export function optional<T>(codec: Codec<T>): Codec<T | undefined> {
  return { ...(codec as Codec<T | undefined>), [OPTIONAL]: true } as Codec<T | undefined>
}
const OPTIONAL = Symbol('optional')

/** An array, made anew. */
export function list<T>(codec: Codec<T>): Codec<T[]> {
  return {
    dump: (values, at) =>
      (values as readonly T[]).map((v, i) => codec.dump(v as Readonly<T>, `${at}[${i}]`)),
    load: (json, at, _fresh, later) => {
      if (!Array.isArray(json)) throw damaged(at, 'is not a list')
      return json.map((v, i) => codec.load(v, `${at}[${i}]`, undefined, later))
    },
  }
}

/** The elements of a list the mission fixes: the same ones, each restored where it is. */
export function each<T>(codec: Codec<T>): Codec<T[]> {
  return {
    dump: (values, at) =>
      (values as readonly T[]).map((v, i) => codec.dump(v as Readonly<T>, `${at}[${i}]`)),
    load: (json, at, fresh, later) => {
      if (!Array.isArray(json)) throw damaged(at, 'is not a list')
      const own = (fresh ?? []) as T[]
      if (json.length !== own.length)
        throw otherMission(at, `has ${json.length} elements, not ${own.length}`)
      json.forEach((v, i) => codec.load(v, `${at}[${i}]`, own[i] as Readonly<T>, later))
      return own
    },
  }
}

function numbers(json: Json, at: string, length: number): number[] {
  if (!Array.isArray(json) || json.length !== length)
    throw damaged(at, `is not a list of ${length} numbers`)
  return json.map((n, i) => num.load(n, `${at}[${i}]`, undefined, []))
}
const dumpNumbers = (values: Iterable<number>, at: string) =>
  Array.from(values, (n) => num.dump(n, at))

export const pair: Codec<[number, number]> = {
  dump: dumpNumbers,
  load: (json, at) => numbers(json, at, 2) as [number, number],
}
export const triple: Codec<[number, number, number]> = {
  dump: dumpNumbers,
  load: (json, at) => numbers(json, at, 3) as [number, number, number],
}
export const four: Codec<[number, number, number, number]> = {
  dump: dumpNumbers,
  load: (json, at) => numbers(json, at, 4) as [number, number, number, number],
}

/** A typed array of the mission's length, filled where it is. */
export function typed<T extends Uint8Array | Int32Array | Float32Array>(): Codec<T> {
  return {
    dump: (values, at) => dumpNumbers(values as Iterable<number>, at),
    load: (json, at, fresh, later) => {
      const own = fresh as unknown as T
      const values = numbers(json, at, own.length)
      later.push(() => own.set(values))
      return own
    },
  }
}

export const texts: Codec<Set<string>> = {
  dump: (set) => [...(set as ReadonlySet<string>)],
  load: (json, at, _fresh, later) => new Set(list(text).load(json, at, undefined, later)),
}

/** Nothing may go unsaved without somebody having decided it. */
function checkFields(value: object, fields: object, at: string): void {
  for (const key of Object.keys(value))
    if (!(key in fields))
      throw new Error(
        `${at}.${key} has no place in a save: say in src/sim/world/save/ whether it is saved`,
      )
}

function dumpFields(value: object, fields: object, at: string): JsonObject {
  checkFields(value, fields, at)
  const out: JsonObject = {}
  for (const [key, field] of Object.entries(fields)) {
    if (field === MISSION || field === REBUILT) continue
    const v = (value as Record<string, unknown>)[key]
    if (v === undefined && OPTIONAL in field) continue
    if (v === undefined) throw new Error(`${at}.${key} is not there to be saved`)
    out[key] = (field as Codec<unknown>).dump(v as object, `${at}.${key}`)
  }
  return out
}

function loadFields(
  json: Json,
  fields: object,
  at: string,
  fresh: object | undefined,
  later: Later,
): object {
  if (!isObject(json)) throw damaged(at, 'is not an object')
  for (const key of Object.keys(json))
    if (!hasOwn(fields, key)) throw damaged(at, `has an unknown field, ${key}`)
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(fields)) {
    if (field === MISSION || field === REBUILT) continue
    if (!hasOwn(json, key)) {
      if (!(OPTIONAL in field)) throw damaged(at, `has no ${key}`)
      // Not there when it was saved: what the new world has is not kept (`part`).
      if (fresh) out[key] = undefined
      continue
    }
    out[key] = (field as Codec<unknown>).load(
      json[key]!,
      `${at}.${key}`,
      (fresh as Record<string, object | undefined> | undefined)?.[key],
      later,
    )
  }
  return out
}

/** A plain object saved whole: restored, it is a new one. */
export function record<T extends object>(fields: Fields<T>): Codec<T> {
  return {
    dump: (value, at) => dumpFields(value, fields, at),
    load: (json, at, _fresh, later) => loadFields(json, fields, at, undefined, later) as T,
  }
}

/** The same, as a list of its fields' values in the order given: shorter. */
export function row<T extends object>(fields: Fields<T>): Codec<T> {
  const keys = Object.keys(fields)
  return {
    dump: (value, at) => Object.values(dumpFields(value, fields, at)),
    load: (json, at, _fresh, later) => {
      if (!Array.isArray(json) || json.length !== keys.length)
        throw damaged(at, `is not a list of ${keys.length} values`)
      const named = Object.fromEntries(keys.map((key, i) => [key, json[i]!]))
      return loadFields(named, fields, at, undefined, later) as T
    },
  }
}

/**
 * An object the new world has already, with fields that are not saved or that others hold on to:
 * it stays, and takes the saved ones.
 */
export function part<T extends object>(fields: PartFields<T>): Codec<T> {
  return {
    dump: (value, at) => dumpFields(value, fields, at),
    load: (json, at, fresh, later) => {
      if (!fresh) throw otherMission(at, 'is not in this one')
      const values = loadFields(json, fields, at, fresh, later)
      later.push(() => Object.assign(fresh, values))
      return fresh as T
    },
  }
}

/** What says which one it is (an id): saved to check that the mission has the same. */
export const key: Codec<string> = {
  dump: (s) => s,
  load: (json, at, fresh) => {
    if (json !== fresh) throw otherMission(at, `is ${JSON.stringify(json)}, not ${fresh}`)
    return fresh
  },
}

/** One of several objects, told apart by the text in their field `tag`. */
export function variant<T extends object, K extends keyof T & string>(
  tag: K,
  codecs: { readonly [V in T[K] & string]: Codec<Extract<T, { [P in K]: V }>> },
): Codec<T> {
  const codecOf = (name: unknown) =>
    typeof name === 'string' && hasOwn(codecs, name)
      ? (codecs as unknown as Record<string, Codec<T>>)[name]
      : undefined
  return {
    dump: (value, at) => {
      const codec = codecOf((value as T)[tag])
      if (!codec) throw new Error(`${at}: a save does not know the ${tag} ${(value as T)[tag]}`)
      return codec.dump(value, at)
    },
    load: (json, at, fresh, later) => {
      const codec = isObject(json) ? codecOf(json[tag]) : undefined
      if (!codec) throw damaged(at, `has no ${tag} it can have`)
      return codec.load(json, at, fresh, later)
    },
  }
}
