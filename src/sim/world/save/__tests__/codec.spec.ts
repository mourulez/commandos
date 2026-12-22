import { describe, expect, it } from 'vitest'

import {
  type Codec,
  each,
  flag,
  type Json,
  key,
  type Later,
  list,
  MISSION,
  num,
  oneOf,
  optional,
  orNull,
  part,
  REBUILT,
  record,
  row,
  SaveError,
  text,
  texts,
  typed,
  variant,
} from '../codec'

/** Through the text of its JSON, into `fresh`. */
function trip<T>(codec: Codec<T>, value: T, fresh?: T): T {
  const later: Later = []
  const json = JSON.parse(JSON.stringify(codec.dump(value as Readonly<T>, 'it'))) as Json
  const back = codec.load(json, 'it', fresh as Readonly<T> | undefined, later)
  for (const change of later) change()
  return back
}
function reason(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SaveError) return error.reason
    throw error
  }
  return 'none'
}
const load = <T>(codec: Codec<T>, json: Json, fresh?: T) =>
  codec.load(json, 'it', fresh as Readonly<T> | undefined, [])

describe('the pieces of a save', () => {
  it('keeps every number, those JSON cannot write too', () => {
    for (const n of [0, -0, 1.1, -7, 1e-300, 0.1 + 0.2, NaN, Infinity, -Infinity])
      expect(trip(num, n)).toBe(n)
    expect(reason(() => load(num, 'seven'))).toBe('damaged')
    expect(reason(() => load(num, null))).toBe('damaged')
  })

  it('keeps null, what is not there and an empty list apart', () => {
    const it = record<{ a: number | null; b?: number; c: number[] }>({
      a: orNull(num),
      b: optional(num),
      c: list(num),
    })
    expect(trip(it, { a: null, c: [] })).toStrictEqual({ a: null, c: [] })
    expect(trip(it, { a: -0, b: 0, c: [NaN] })).toStrictEqual({ a: -0, b: 0, c: [NaN] })
    expect(reason(() => load(it, { a: null }))).toBe('damaged')
    expect(reason(() => load(it, { a: null, c: [], d: 1 }))).toBe('damaged')
    expect(reason(() => load(it, [1]))).toBe('damaged')
  })

  it('keeps sets in their order, typed arrays where they are and rows by position', () => {
    expect([...trip(texts, new Set(['b', 'a']))]).toEqual(['b', 'a'])
    const own = new Float32Array(2)
    expect(trip(typed<Float32Array>(), new Float32Array([0.1, -0]), own)).toBe(own)
    expect([...own]).toEqual([Math.fround(0.1), -0])
    const point = row<{ x: number; on: boolean }>({ x: num, on: flag })
    expect(point.dump({ x: 3, on: true }, 'it')).toEqual([3, true])
    expect(trip(point, { x: 3, on: true })).toEqual({ x: 3, on: true })
    expect(reason(() => load(point, [3]))).toBe('damaged')
  })

  it('tells the variants apart, and knows no others', () => {
    type Shape = { is: 'dot'; x: number } | { is: 'word'; s: string }
    const shape = variant<Shape, 'is'>('is', {
      dot: record<Extract<Shape, { is: 'dot' }>>({ is: oneOf('dot'), x: num }),
      word: record<Extract<Shape, { is: 'word' }>>({ is: oneOf('word'), s: text }),
    })
    expect(
      trip<Shape[]>(list(shape), [
        { is: 'word', s: 'a' },
        { is: 'dot', x: 1 },
      ]),
    ).toEqual([
      { is: 'word', s: 'a' },
      { is: 'dot', x: 1 },
    ])
    expect(reason(() => load(shape, { is: 'toString' }))).toBe('damaged')
    expect(() => shape.dump({ is: 'line' } as unknown as Shape, 'it')).toThrow(/line/)
  })

  it('restores a part where it is, with what is not saved as the new one has it', () => {
    interface Thing {
      id: string
      sprites: object
      cache: number
      at?: number
    }
    const thing = part<Thing>({
      id: key,
      sprites: MISSION,
      cache: REBUILT,
      at: optional(num),
    })
    const make = (id: string, at?: number): Thing => ({
      id,
      sprites: {},
      cache: 0,
      ...(at === undefined ? {} : { at }),
    })
    const saved = { ...make('A'), cache: 7 }
    const fresh = make('A', 5)
    const { sprites } = fresh
    expect(trip(thing, saved, fresh)).toBe(fresh)
    expect(fresh.sprites).toBe(sprites)
    expect(fresh.cache).toBe(0)
    // It was not there when it was saved.
    expect(fresh.at).toBeUndefined()
    expect(reason(() => trip(thing, saved, make('B')))).toBe('mission')
    expect(reason(() => trip(thing, saved))).toBe('mission')
    expect(reason(() => trip(each(thing), [saved], []))).toBe('mission')
  })

  it('changes nothing until all of it has been read', () => {
    const it = part<{ a: number }>({ a: num })
    const [first, second] = [{ a: 0 }, { a: 0 }]
    expect(reason(() => load(each(it), [{ a: 1 }, { a: 'x' }], [first, second]))).toBe('damaged')
    expect(first).toEqual({ a: 0 })
  })

  it('does not save what nobody has said how to save', () => {
    const it = part<{ a: number }>({ a: num })
    expect(() => it.dump({ a: 1, b: 2 } as { a: number }, 'it')).toThrow(/it\.b has no place/)
    expect(() => it.dump({} as { a: number }, 'it')).toThrow(/it\.a is not there/)
    // @ts-expect-error a field with no place does not even compile
    part<{ a: number; b?: number }>({ a: num })
  })
})
