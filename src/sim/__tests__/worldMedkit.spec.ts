import { describe, expect, it } from 'vitest'

import { type KitInput, verbCount, verbShown } from '../verbs'
import { MEDKIT, type Unit, type UnitInit, type World } from '../world'
import { beret, lines, run, soldier, until, world, worldOn } from './fixtures'

const DRIVER: KitInput = {
  items: [{ token: 'IT_BOTIQUIN', available: true }],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'AuBotiquin', charisma: 200 },
  ],
}

/** The driver: his ANM has no JERINGA, unless `syringe` gives him one of so many ticks. */
const driver = (x: number, syringe?: number): UnitInit => {
  const d = beret(x, 150, 'D', DRIVER)
  return syringe === undefined
    ? d
    : {
        ...d,
        sequences: {
          ...d.sequences,
          JERINGA: {
            name: 'JERINGA',
            frames: 4,
            directions: 1,
            duration: syringe,
            distance: 0,
            loop: false,
          },
        },
      }
}

/** The green beret, with his name's energy: 200 at most. */
const wounded = (x: number): UnitInit => ({ ...beret(x), name: 'COMANDO' })

const heal = (w: World, target: string) => {
  const t = w.unit(target)!
  w.command({
    type: 'verb',
    unit: 'D',
    verb: 'BOTIQUIN',
    target: { x: t.x, y: t.y, unit: t.id, object: null },
  })
}

const hurt = (u: Unit, energy: number) => (u.energy!.current = energy)
const doses = (w: World) => verbCount(w.unit('D')!.kit!, 'BOTIQUIN')
const injecting = (w: World) => until(w, () => w.unit('D')!.verb?.state === MEDKIT.inject)
const over = (w: World) => until(w, () => w.unit('D')!.verb?.phase === 'end')

describe('the first-aid kit', () => {
  it('goes to the wounded one, injects him with JERINGA and spends one dose', () => {
    const w = world([driver(120, 8), wounded(300)])
    const d = w.unit('D')!
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(d.verb).toMatchObject({ verb: 'BOTIQUIN', state: MEDKIT.chase, stub: false })
    injecting(w)
    expect(d.path).toEqual([])
    expect(d.pose).toEqual({ name: 'JERINGA', speed: 1 })
    // 8 ticks of JERINGA: it never counts to 10, so the dose goes in at its end.
    run(w, 9)
    expect([a.energy!.current, doses(w)]).toEqual([100, 6])
    w.step()
    expect([a.energy!.current, doses(w)]).toEqual([134, 5])
    expect(d.verb).toMatchObject({ phase: 'end', result: 'done' })
    expect(d.pose).toBeNull()
    expect(d.kit!.running).toBeNull()
    expect(d.arbiter?.owner).toBeNull()
  })

  it('puts the dose in at the 10th tick of a longer JERINGA, and goes on to its end', () => {
    const w = world([driver(120, 14), wounded(150)])
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    injecting(w)
    run(w, 9)
    expect(a.energy!.current).toBe(100)
    w.step()
    expect([a.energy!.current, doses(w)]).toEqual([134, 5])
    expect(w.unit('D')!.verb!.phase).toBe('act')
    expect(over(w)).toBe(6)
    expect(a.energy!.current).toBe(134)
  })

  it('without JERINGA in his ANM, injects in two ticks', () => {
    const w = world([driver(120), wounded(150)])
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    injecting(w)
    expect(w.unit('D')!.pose).toBeNull()
    w.step()
    expect(a.energy!.current).toBe(100)
    w.step()
    expect([a.energy!.current, doses(w)]).toEqual([134, 5])
  })

  it('injects himself where he stands, without going over his most', () => {
    const w = world([driver(120)])
    const d = w.unit('D')!
    hurt(d, d.energy!.max - 10)
    heal(w, 'D')
    over(w)
    expect([d.x, d.energy!.current, doses(w)]).toEqual([120, d.energy!.max, 5])
  })

  it('only walks up to a soldier, wounded as he is', () => {
    const w = world([driver(120), soldier('S', 400)])
    const s = w.unit('S')!
    hurt(s, 40)
    heal(w, 'S')
    w.step()
    expect(w.unit('D')!.verb!.phase).toBe('end')
    expect(w.unit('D')!.path.length).toBeGreaterThan(0)
    run(w, 200)
    expect([s.energy!.current, doses(w)]).toEqual([40, 6])
  })

  it('only walks up to one who is whole, and stays for himself saying MV', () => {
    const w = world([driver(120), wounded(400)])
    const d = w.unit('D')!
    heal(w, 'D')
    w.step()
    expect([d.path, d.verb!.phase, doses(w)]).toEqual([[], 'end', 6])
    expect(lines(w)).toEqual(['MV'])
    heal(w, 'A')
    w.step()
    expect(d.verb!.phase).toBe('end')
    expect(d.kit!.running).toBeNull()
    expect(d.path.length).toBeGreaterThan(0)
    expect(lines(w)).toContain('MV')
    run(w, 200)
    expect(doses(w)).toBe(6)
  })

  it('goes to a body, spends a dose on it and leaves it dead', () => {
    const w = world([driver(120), wounded(300)])
    const a = w.unit('A')!
    w.impact(a, { type: 7, power: 1000, from: 'D' })
    run(w, 30)
    expect(a.death).not.toBeNull()
    heal(w, 'A')
    run(w, 200)
    expect([w.unit('D')!.verb!.phase, a.energy!.current, doses(w)]).toEqual(['end', 0, 5])
    expect(a.death).not.toBeNull()
  })

  it('spends the dose too on one who dies while being injected', () => {
    const w = world([driver(120, 14), wounded(150)])
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    injecting(w)
    w.impact(a, { type: 7, power: 1000, from: 'D' })
    over(w)
    expect([a.energy!.current, doses(w)]).toEqual([0, 5])
  })

  it('goes on after one who goes into a house on the way', () => {
    const w = world([driver(120), wounded(300)])
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    w.step()
    a.house = 'H'
    over(w)
    expect([a.energy!.current, doses(w)]).toEqual([134, 5])
  })

  it('with no way to him says NM once and waits, still on, until he is within reach', () => {
    // A column with no ground between the two.
    const w = worldOn([driver(120), wounded(650)], (c) => (c === 4 ? null : {}))
    const d = w.unit('D')!
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    w.step()
    until(w, () => d.path.length === 0)
    run(w, 5)
    expect(lines(w)).toEqual(['MV', 'NM'])
    expect(d.verb).toMatchObject({ phase: 'act', state: MEDKIT.chase })
    expect(d.kit!.running).toBe('BOTIQUIN')
    a.x = d.x + d.radius + a.radius + 1
    a.y = d.y
    over(w)
    expect([a.energy!.current, doses(w)]).toEqual([134, 5])
  })

  it('follows the wounded one while going, and goes on to his body if he dies', () => {
    const w = world([driver(120), wounded(300)])
    const a = w.unit('A')!
    hurt(a, 100)
    heal(w, 'A')
    w.command({ type: 'moveTo', unit: 'A', x: 600, y: 150, run: false })
    injecting(w)
    expect(a.x).toBeGreaterThan(300)
    over(w)
    expect(a.energy!.current).toBe(134)

    heal(w, 'A')
    run(w, 1)
    w.command({ type: 'moveTo', unit: 'D', x: 120, y: 150, run: false })
    run(w, 200)
    heal(w, 'A')
    w.step()
    w.impact(a, { type: 7, power: 1000, from: 'D' })
    over(w)
    expect([a.energy!.current, doses(w)]).toEqual([0, 4])
  })

  it('walks away with a tap on the ground, saying MV and no NM, and keeps the dose', () => {
    const w = world([driver(120, 14), wounded(150)])
    const d = w.unit('D')!
    hurt(w.unit('A')!, 100)
    heal(w, 'A')
    injecting(w)
    lines(w)
    w.command({ type: 'moveTo', unit: 'D', x: 500, y: 150, run: false })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect([d.verb!.phase, d.pose, d.kit!.running]).toEqual(['end', null, null])
    expect(d.path.length).toBeGreaterThan(0)
    run(w, 30)
    expect(doses(w)).toBe(6)
  })

  it('stands up to inject', () => {
    const w = world([driver(120), wounded(200)])
    const d = w.unit('D')!
    hurt(w.unit('A')!, 100)
    w.command({ type: 'crouch', unit: 'D', crouched: true })
    run(w, 20)
    heal(w, 'A')
    injecting(w)
    expect(d.crouched).toBe(false)
  })

  it('hides the verb once the doses run out', () => {
    const w = world([driver(120), wounded(150)])
    const a = w.unit('A')!
    for (let i = 0; i < 6; i++) {
      hurt(a, 1)
      heal(w, 'A')
      w.step()
      over(w)
    }
    expect(doses(w)).toBe(0)
    expect(verbShown(w.unit('D')!.kit!, 'BOTIQUIN')).toBe(false)
  })
})
