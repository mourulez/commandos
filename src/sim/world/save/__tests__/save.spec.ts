import { describe, expect, it } from 'vitest'

import type { EntityRoute } from '@/formats/entities'

import {
  armed,
  barrel,
  BERET,
  beret,
  run,
  soldier,
  until,
  world,
} from '../../../__tests__/fixtures'
import { IMPACT } from '../../../explosion'
import { heardNoises, startNoise } from '../../../noise'
import { impactBarrel } from '../../../objects'
import { patrolRoute } from '../../../patrol'
import { banpe2Calm, SoldierBrains } from '../../../soldiers'
import { squadBehaviours } from '../../../squad'
import { type Behaviour, SAVE_VERSION, SaveError, type World, type WorldSave } from '../../../world'

const VISION = { range: 300, aperture: 60, head: 0, height: 40, turn: 5, eyes: 29 }

/** The green beret and two soldiers, one of them with a behaviour that keeps something. */
function make(soldiers = ['S', 'T']): World {
  const brains = new SoldierBrains()
  const men = soldiers.map((id, i) =>
    soldier(id, 450 + 200 * i, 150, { behaviour: banpe2Calm(brains), vision: VISION }),
  )
  return world([beret(150, 150, 'A', armed(BERET)), ...men], [], undefined, { brains })
}
/** What a world is, whole: its save, where nothing is left out unseen. */
const whole = (w: World) => JSON.stringify(w.dump())

/** In the middle of a walk, with an order not yet begun and a soldier just shot. */
function busy(): World {
  const w = make()
  w.command({ type: 'moveTo', unit: 'A', x: 380, y: 160, run: true })
  run(w, 12)
  w.impact(w.unit('T')!, { type: 1, power: 500, from: 'A' })
  run(w, 3)
  w.command({ type: 'crouch', unit: 'A', crouched: true })
  return w
}

function failure(run: () => unknown): SaveError {
  try {
    run()
  } catch (error) {
    if (error instanceof SaveError) return error
    throw error
  }
  throw new Error('It was restored')
}

describe('World.dump and World.restore (docs/motor/guardado.md)', () => {
  it('goes on from the save as the world saved, through the text of its JSON', () => {
    const w = busy()
    const saved = w.dump()
    expect(saved.version).toBe(SAVE_VERSION)
    const text = JSON.stringify(saved)
    expect(JSON.parse(text)).toStrictEqual(saved)
    const other = make()
    other.restore(JSON.parse(text))
    expect(other.tick).toBe(w.tick)
    expect(whole(other)).toBe(text)
    for (let t = 0; t < 100; t++) {
      w.step()
      other.step()
      expect(whole(other)).toBe(whole(w))
    }
    expect(other.unit('A')!.crouched).toBe(true)
    expect(other.unit('T')!.death?.phase).toBe('body')
    expect(other.takeSounds()).toEqual(w.takeSounds())
    expect(other.takeSaid()).toEqual(w.takeSaid())
  })

  it('does not change the world saved, and the save does not change with it', () => {
    const [w, twin] = [busy(), busy()]
    const saved = w.dump()
    const text = JSON.stringify(saved)
    run(w, 50)
    run(twin, 50)
    expect(whole(w)).toBe(whole(twin))
    expect(JSON.stringify(saved)).toBe(text)
    // Two worlds from the same save have nothing in common.
    const [one, two] = [make(), make()]
    one.restore(saved)
    two.restore(saved)
    run(one, 50)
    expect(whole(two)).toBe(text)
  })

  it('refuses a save of another version of the format', () => {
    const w = make()
    const saved: WorldSave = { ...busy().dump(), version: SAVE_VERSION + 1 }
    const error = failure(() => w.restore(saved))
    expect(error.reason).toBe('version')
    expect(error.message).toContain(`${SAVE_VERSION + 1}`)
    expect(whole(w)).toBe(whole(make()))
  })

  it('refuses what is not a save, or one that has been changed', () => {
    const w = make()
    const saved = busy().dump()
    const state = saved.state as { world: { units: { x: number }[] }; swaps: [] }
    const changed = structuredClone(saved) as unknown as { state: typeof state }
    changed.state.world.units[0]!.x += 1
    const broken: unknown[] = [
      null,
      undefined,
      7,
      'save',
      [],
      {},
      { version: SAVE_VERSION },
      { version: SAVE_VERSION, sum: saved.sum, state: null },
      { ...saved, sum: 0 },
      changed,
    ]
    for (const save of broken) expect(failure(() => w.restore(save)).reason).toBe('damaged')
    expect(whole(w)).toBe(whole(make()))
  })

  it('refuses a save of another mission, with the new world as it was', () => {
    const saved = busy().dump()
    for (const others of [['S'], ['S', 'U']]) {
      const w = make(others)
      expect(failure(() => w.restore(saved)).reason).toBe('mission')
      expect(whole(w)).toBe(whole(make(others)))
    }
  })

  it('is only restored in a new world', () => {
    const w = busy()
    expect(() => w.restore(busy().dump())).toThrow(/new world/)
  })

  it.each(['a shot', 'a barrel'])('keeps the noise of %s for the ears of the next tick', (what) => {
    /** What a soldier hears when its turn comes. */
    let heard: string[] = []
    const listener: Behaviour = {
      memory: null,
      tick: (_, it) => {
        heard = heardNoises(it).map((n) => `${n.code} ${n.by}`)
      },
    }
    const fresh = () =>
      world(
        [beret(150, 150, 'A', armed(BERET)), soldier('S', 850, 150, { behaviour: listener })],
        [barrel('B', 450)],
      )
    const w = fresh()
    startNoise(w.lastingNoises, { kind: 2, code: 'DCOY', by: 'D', at: [1, 2, 3], sector: 4 })
    if (what === 'a barrel') impactBarrel(w.object('B')!, IMPACT.shot)
    else {
      w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA' })
      run(w, 20)
      const target = { x: 150, y: 250, unit: null, object: null }
      w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA', target })
    }
    until(w, () => w.noises.length > 0, 20)
    expect(w.noises.length).toBeGreaterThan(0)
    const other = fresh()
    other.restore(JSON.parse(JSON.stringify(w.dump())))
    expect(other.noises).toEqual(w.noises)
    expect(other.lastingNoises).toEqual(w.lastingNoises)
    const made = w.noises.map((n) => `${n.code} ${n.by}`)
    expect(made).toEqual(what === 'a barrel' ? ['XPLO B'] : ['PING A', 'PIPA A'])
    other.step()
    expect(heard).toEqual([...made, 'DCOY D'])
    other.step()
    expect(heard).toEqual(['DCOY D'])
  })

  it('keeps every number of the world and of what the behaviours remember', () => {
    const route: EntityRoute = {
      name: 'R',
      type: 'PINGPONG',
      speed: 1.5,
      points: [250, 750].map((x) => ({ position: [x, 150, 0], wait: 0, angle: 0, speed: 1.5 })),
    }
    const patrolled = () => {
      const ids = ['C', 'S', 'T']
      const brains = new SoldierBrains()
      const squad = squadBehaviours(ids, route, { columns: 2, formX: 40, formY: 30 })
      const behaviours: Behaviour[] = [...squad, patrolRoute(route), banpe2Calm(brains)]
      const men = behaviours.map((behaviour, i) =>
        soldier(ids[i] ?? `U${i}`, 100 + 100 * i, 150, { behaviour }),
      )
      return world(men, [], undefined, { brains })
    }
    /** Every number and every yes or no of `it` changed, each number to another one. */
    let next = 1000
    const scramble = (it: object) => {
      for (const [k, v] of Object.entries(it)) {
        if (typeof v === 'number') Object.assign(it, { [k]: next++ })
        else if (typeof v === 'boolean') Object.assign(it, { [k]: !v })
        else if (v && typeof v === 'object') scramble(v)
      }
    }
    const numbers = (w: World) => Object.entries(w).filter(([, v]) => typeof v === 'number')
    const memories = (w: World) => w.units.map((u) => u.behaviour!.memory)

    const w = patrolled()
    run(w, 40)
    for (const [k] of numbers(w)) Object.assign(w, { [k]: next++ })
    for (const memory of memories(w)) scramble(memory!)
    const other = patrolled()
    other.restore(JSON.parse(JSON.stringify(w.dump())))
    expect(numbers(w).length).toBeGreaterThan(5)
    expect(numbers(other)).toEqual(numbers(w))
    expect(new Set(memories(w).map((m) => m!.kind))).toEqual(
      new Set(['corporal', 'place', 'route', 'smoker']),
    )
    expect(memories(other)).toEqual(memories(w))
  })

  it('does not save a field that nobody has classified, wherever it is', () => {
    const places: Record<string, (w: World) => object | null | undefined> = {
      world: (w) => w,
      unit: (w) => w.unit('A'),
      kit: (w) => w.unit('A')!.kit,
      vision: (w) => w.unit('S')!.vision,
      simulator: (w) => w.unit('A')!.sim,
      death: (w) => w.unit('T')!.death,
      memory: (w) => w.unit('S')!.behaviour?.memory,
    }
    const missing = Object.entries(places).filter(([, place]) => {
      const w = busy()
      Object.assign(place(w)!, { novelty: 1 })
      try {
        w.dump()
        return true
      } catch (error) {
        return !/novelty has no place in a save/.test(String(error))
      }
    })
    expect(missing).toEqual([])
  })

  it('does not save a behaviour that does not say what it remembers', () => {
    const ticks = { tick() {} }
    const w = world([soldier('S', 450, 150, { behaviour: ticks })])
    expect(() => w.dump()).toThrow(/memory/)
    // Nor one that counts with the counters of another world.
    const apart = banpe2Calm(new SoldierBrains())
    expect(() => world([soldier('S', 450, 150, { behaviour: apart })]).dump()).toThrow(/brains/)
    const none = () => world([soldier('S', 450, 150, { behaviour: { memory: null, tick() {} } })])
    const saved = none().dump()
    const back = none()
    back.restore(saved)
    expect(back.unit('S')!.behaviour).not.toBeNull()
  })
})
