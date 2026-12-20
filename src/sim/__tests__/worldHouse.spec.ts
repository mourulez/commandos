import { describe, expect, it } from 'vitest'

import { verbStack, type KitInput } from '../verbs'
import { HOUSE_DOOR, HOUSE_SEATS, HOUSE_TYPE, type HouseInit, type Unit } from '../world'
import { BERET, beret, lines, run, soldier, until, world } from './fixtures'

/** The green beret with acUsaHab and auUsarVehiculo, as every commando of MAPA0000 and MAPA0001. */
const RIDER: KitInput = {
  ...BERET,
  actions: [...(BERET.actions ?? []), { name: 'auUsarVehiculo', charisma: 200 }],
}
const commando = (x: number, id = 'A', y = 150) => ({
  ...beret(x, y, id, RIDER),
  rider: { skills: 0, use: 0 },
})

/** ALBERGUE03 of MAPA0000 as the world sees it: its door at (700, 150), a house. */
const HOUSE: HouseInit = { id: 'ALBERGUE03', entry: [700, 150, 0], exit: [700, 150, 0] }

const stack = (...units: Unit[]) => verbStack(units.map((u) => u.kit!)).map((e) => e.id)

/** Taps the house for `id` and steps until it is in (or `max` ticks). */
function goIn(w: ReturnType<typeof world>, id: string, max = 400) {
  w.command({ type: 'use', unit: id, object: HOUSE.id })
  return until(w, () => w.unit(id)!.house !== null, max)
}

describe('going into a house', () => {
  it('walks to its door saying MV, waits for the door and goes in: hidden, unseen, its stack CASA', () => {
    const w = world([commando(300)], [], () => 0, { houses: [HOUSE] })
    const a = w.unit('A')!
    expect(w.canUse('A', HOUSE.id)).toBe(true)
    w.command({ type: 'use', unit: 'A', object: HOUSE.id })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    until(w, () => a.path.length === 0 && Math.hypot(a.x - 700, a.y - 150) < 20)
    expect(a.house).toBeNull()
    // The door: HOUSE_DOOR ticks of its count, then in (FUN_00538c00).
    const waited = until(w, () => a.house !== null)
    expect(waited).toBeGreaterThanOrEqual(HOUSE_DOOR)
    expect(waited).toBeLessThanOrEqual(HOUSE_DOOR + 2)
    expect(a.house).toBe(HOUSE.id)
    expect(a.unlisted).toBe(true)
    expect(a.use).toBeNull()
    expect(stack(a)).toEqual(['CASA'])
    expect(w.canUse('A', HOUSE.id)).toBe(false)
  })

  it('the barracks, a prison and a fallen house are not gone into; a soldier does not use it', () => {
    const barracks = { ...HOUSE, id: 'BUNKER', type: HOUSE_TYPE.barracks }
    const prison = { ...HOUSE, id: 'CARCEL_INT', type: HOUSE_TYPE.prison }
    const w = world([commando(300), soldier('S', 500)], [], () => 0, {
      houses: [barracks, prison],
    })
    expect(w.canUse('A', 'BUNKER')).toBe(false)
    expect(w.canUse('A', 'CARCEL_INT')).toBe(false)
    expect(w.canUse('S', 'BUNKER')).toBe(false)
    expect(w.canUse('A', 'NOWHERE')).toBe(false)
  })

  it('a commando without acUsaHab does not go in', () => {
    const w = world([beret(300)], [], () => 0, { houses: [HOUSE] })
    expect(w.canUse('A', HOUSE.id)).toBe(false)
  })

  it('a full house takes nobody else', () => {
    const units = Array.from({ length: HOUSE_SEATS + 1 }, (_, i) =>
      commando(100 + 20 * i, `C${i}`, 50 + (i % 3) * 100),
    )
    const w = world(units, [], () => 0, { houses: [HOUSE] })
    for (let i = 0; i < HOUSE_SEATS; i++) {
      const u = w.unit(`C${i}`)!
      expect(w.linkEnter(u, HOUSE.id, [u.x, u.y])).toBe(true)
    }
    expect(w.units.filter((u) => u.house === HOUSE.id)).toHaveLength(HOUSE_SEATS)
    expect(w.canUse(`C${HOUSE_SEATS}`, HOUSE.id)).toBe(false)
    // Nor a patrol's link (FUN_00538b20 is everyone's).
    const last = w.unit(`C${HOUSE_SEATS}`)!
    expect(w.linkEnter(last, HOUSE.id, [last.x, last.y])).toBe(false)
  })

  it('another order on its way calls it off', () => {
    const w = world([commando(300)], [], () => 0, { houses: [HOUSE] })
    const a = w.unit('A')!
    w.command({ type: 'use', unit: 'A', object: HOUSE.id })
    run(w, 10)
    w.command({ type: 'moveTo', unit: 'A', x: 100, y: 150, run: false })
    run(w, 200)
    expect(a.house).toBeNull()
    expect(a.use).toBeNull()
  })

  it('inside, taps on the map do nothing', () => {
    const w = world([commando(300)], [], () => 0, { houses: [HOUSE] })
    const a = w.unit('A')!
    goIn(w, 'A')
    const [x, y] = [a.x, a.y]
    w.command({ type: 'moveTo', unit: 'A', x: 100, y: 150, run: false })
    run(w, 50)
    expect(a.house).toBe(HOUSE.id)
    expect([a.x, a.y]).toEqual([x, y])
  })
})

describe('getting out of a house: CASA', () => {
  it('waits for the door, still in, and comes out at its .XYZSALIDA with its stack back', () => {
    const out: HouseInit = { ...HOUSE, exit: [700, 250, 0] }
    const w = world([commando(300)], [], () => 0, { houses: [out] })
    const a = w.unit('A')!
    goIn(w, 'A')
    w.command({ type: 'verb', unit: 'A', verb: 'CASA' })
    w.step()
    // At the door, still in, while it opens (FUN_005377f0, state 4).
    expect(a.house).toBe(HOUSE.id)
    expect([a.x, a.y]).toEqual([700, 250])
    const ticks = until(w, () => a.house === null)
    expect(ticks).toBeGreaterThanOrEqual(HOUSE_DOOR)
    expect(ticks).toBeLessThanOrEqual(HOUSE_DOOR + 1)
    expect(a.unlisted).toBe(false)
    expect(a.kit!.aboard).toBeNull()
    expect(stack(a)).not.toContain('CASA')
    expect(stack(a)).toContain('MANO')
    expect(w.canUse('A', HOUSE.id)).toBe(true)
  })

  it('with nowhere to come out at, says IM and stays in', () => {
    const nowhere: HouseInit = { ...HOUSE, exit: [5000, 5000, 0] }
    const w = world([commando(300)], [], () => 0, { houses: [nowhere] })
    const a = w.unit('A')!
    goIn(w, 'A')
    w.takeSaid()
    w.command({ type: 'verb', unit: 'A', verb: 'CASA' })
    run(w, 10)
    expect(lines(w)).toEqual(['IM'])
    expect(a.house).toBe(HOUSE.id)
    expect(stack(a)).toEqual(['CASA'])
  })

  it('two in the same house share CASA, and it takes both out; in different ones, they do not', () => {
    const other: HouseInit = { ...HOUSE, id: 'ALBERGUE01', entry: [700, 50, 0] }
    const w = world([commando(300, 'A'), commando(250, 'B')], [], () => 0, {
      houses: [HOUSE, other],
    })
    const [a, b] = [w.unit('A')!, w.unit('B')!]
    w.command({ type: 'use', unit: 'A', object: HOUSE.id })
    w.command({ type: 'use', unit: 'B', object: HOUSE.id })
    until(w, () => a.house !== null && b.house !== null)
    expect(stack(a, b)).toEqual(['CASA'])
    for (const id of ['A', 'B']) w.command({ type: 'verb', unit: id, verb: 'CASA' })
    until(w, () => a.house === null && b.house === null, 20)
    expect([a.house, b.house]).toEqual([null, null])

    w.command({ type: 'use', unit: 'B', object: 'ALBERGUE01' })
    w.command({ type: 'use', unit: 'A', object: HOUSE.id })
    until(w, () => a.house !== null && b.house !== null)
    expect(stack(a, b)).toEqual([])
  })
})
