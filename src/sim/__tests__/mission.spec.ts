// The mission's machine (mission.ts, docs/motor/mision.md §3 and §4), with a view of the world made
// up by each test. With the missions' data: src/engine/game/__tests__/missionGoals.spec.ts.

import { describe, expect, it } from 'vitest'

import type { MissionGoals } from '@/formats/mission'
import { MISSION_WAIT, type MissionState, type MissionView, stepMission } from '../mission'
import { barrel, beret, marine, run, soldier, world } from './fixtures'

const goals = (over: Partial<MissionGoals> = {}): MissionGoals => ({
  script: null,
  objectives: [],
  vehicles: [],
  exit: null,
  parTicks: 3000,
  ...over,
})
const objective = (name: string, over = {}) => ({ name, sound: null, volume: 0, at: null, ...over })

/** Two commandos, a soldier to kill and a barrel for a vehicle: what counts here is their marks. */
function mission(over: Partial<MissionGoals> = {}): MissionState {
  const w = world([beret(150), marine(250), soldier('S', 850)], [barrel('V', 450)], undefined, {
    mission: { goals: goals(over), commandos: ['A', 'B'] },
  })
  return w.mission!
}
const ESCAPE = {
  objectives: [objective('S')],
  vehicles: ['V'],
  exit: [450, 150] as [number, number],
}

/** Steps it `ticks` times with this view, and returns what it announces: [step, code, result]. */
function step(m: MissionState, view: Partial<MissionView>, ticks = 1) {
  const got: [number, number, string][] = []
  for (let t = 1; t <= ticks; t++) {
    stepMission(m, { alive: 2, inside: 0, atExit: false, ...view }, undefined)
    for (const { code, result } of m.notices.splice(0)) got.push([t, code, result])
  }
  return got
}
const mark = (m: MissionState, list: 'commandos' | 'objectives' | 'vehicles', done = true) =>
  m[list].forEach((x) => Object.assign(x, { marked: true, done }))

describe('stepMission', () => {
  it('with no vehicle, is won with the objectives met and everyone alive, wherever they are', () => {
    const m = mission({ objectives: [objective('S')] })
    expect(step(m, {}, 5)).toEqual([])
    mark(m, 'objectives', false)
    expect(step(m, {}, 300)).toEqual([[1, 1, 'won']])
    expect(m.ticks).toBe(6)
  })

  it('with no objectives, is won by getting everyone into the vehicle, and it to the way out', () => {
    const m = mission({ ...ESCAPE, objectives: [] })
    expect(step(m, { inside: 1, atExit: true }, 5)).toEqual([])
    expect(step(m, { inside: 2 }, 5)).toEqual([])
    expect(step(m, { inside: 2, atExit: true }, 5)).toEqual([[1, 1, 'won']])
    // With no PUNTOHUIDA, anywhere will do.
    expect(step(mission({ ...ESCAPE, exit: null, objectives: [] }), { inside: 2 })).toEqual([
      [1, 1, 'won'],
    ])
  })

  it('warns with 3 once each time everyone gets in', () => {
    const m = mission(ESCAPE)
    const out = { inside: 2, atExit: true }
    expect(step(m, out, 50)).toEqual([[1, 3, 'warning']])
    expect(step(m, { inside: 1, atExit: true })).toEqual([])
    expect(step(m, out, 50)).toEqual([[1, 3, 'warning']])
    // One of the commandos in it is still dying: they are as many as inside, not as alive.
    expect(step(m, { alive: 1, inside: 2, atExit: true })).toEqual([])
    expect(m.rearmed).toBe(true)
  })

  it('without a vehicle nothing rearms the warnings', () => {
    const m = mission({ objectives: [objective('S')] })
    mark(m, 'commandos')
    expect(step(m, { alive: 1 }, 50)).toEqual([[1, 8, 'warning']])
    expect(m.rearmed).toBe(false)
  })

  it('all dead, it is lost 101 ticks later, and nothing changes it', () => {
    const m = mission({ objectives: [objective('S')] })
    expect(step(m, { alive: 0 })).toEqual([])
    expect(m).toMatchObject({ waiting: true, countdown: MISSION_WAIT, pending: 4 })
    mark(m, 'objectives')
    expect(step(m, {}, 300)).toEqual([[101, 4, 'lost']])
  })

  it('without its vehicle: 5, once, and 7 when the objectives have burnt down', () => {
    const m = mission(ESCAPE)
    mark(m, 'vehicles', false)
    expect(step(m, {}, 300)).toEqual([[102, 5, 'warning']])
    mark(m, 'objectives', false)
    expect(step(m, {}, 300)).toEqual([])
    mark(m, 'objectives')
    expect(step(m, {}, 300)).toEqual([[102, 7, 'lost']])
    const none = mission({ ...ESCAPE, objectives: [] })
    mark(none, 'vehicles')
    expect(step(none, {}, 300)).toEqual([[102, 6, 'lost']])
  })

  it('the 5 is not told if nothing has rearmed the warnings, but it counts as told', () => {
    const m = mission(ESCAPE)
    expect(step(m, { inside: 2, atExit: true })).toEqual([[1, 3, 'warning']])
    // The vehicle blows up with everyone still in it.
    mark(m, 'vehicles')
    expect(step(m, { inside: 2, atExit: true }, 300)).toEqual([])
    expect(m).toMatchObject({ toldVehicle: true, rearmed: true, waiting: false })
  })

  it('with a dead commando it is lost once the rest are in, wherever they are', () => {
    const m = mission(ESCAPE)
    mark(m, 'commandos')
    mark(m, 'objectives')
    expect(step(m, { alive: 1 }, 5)).toEqual([[1, 8, 'warning']])
    expect(step(m, { alive: 1, inside: 1 }, 5)).toEqual([[1, 2, 'lost']])
  })

  it('announces with what it had counted', () => {
    const m = mission({ objectives: [objective('S')], parTicks: 50 })
    m.lost = 70
    step(m, {}, 9)
    mark(m, 'objectives')
    stepMission(m, { alive: 2, inside: 0, atExit: false }, undefined)
    expect(m.notices[0]!.score).toEqual({
      ticks: 10,
      parTicks: 50,
      lost: 70,
      commandos: 2,
      destroyed: {
        soldiers: 0,
        vehicles: 0,
        buildings: 0,
      },
      total: {
        soldiers: 1,
        vehicles: 0,
        buildings: 0,
      },
    })
  })
})

describe('the mission in the world', () => {
  const make = (over: Partial<MissionGoals> = {}) =>
    world([beret(150), soldier('S', 850)], [barrel('V', 450)], undefined, {
      mission: { goals: goals(over), commandos: ['A'] },
    })

  it('there is none if a name is nothing in the world, with its case; it says which', () => {
    const over = { objectives: [objective('S'), objective('s')], vehicles: ['V', 'CAMION'] }
    const w = make(over)
    expect(w.missingGoals(goals(over))).toEqual(['s', 'CAMION'])
    expect(w.mission).toBeNull()
    w.impact(w.unit('A')!, { type: 1, power: 0, from: null })
    run(w, 200)
    expect(w.takeNotices()).toEqual([])
    // Nor is its save of the world that has them, nor the other way round.
    const [without, whole] = [make(over).dump(), make().dump()]
    expect(() => make().restore(without)).toThrow(/another mission/)
    expect(() => make(over).restore(whole)).toThrow(/another mission/)
  })

  it('a point to escape through with no sector is as none', () => {
    expect(make({ exit: [250, 150] }).mission!.exit).toBe(12)
    expect(make({ exit: [-500, 0] }).mission!.exit).toBe(-1)
  })

  it('a person is met once fallen, sounding once, and the mission sees it in the next tick', () => {
    const w = make({
      objectives: [objective('S', { sound: 'XPLO', volume: 0.5, at: [10, 20, 0] })],
    })
    w.impact(w.unit('S')!, { type: 1, power: 0, from: null })
    let ticks = 0
    while (!w.events.some((e) => e.type === 'dead') && ticks++ < 50) w.step()
    expect(w.takeSounds()).toEqual([{ effect: 'XPLO', volume: 0.5, at: [10, 20] }])
    expect(w.mission!.objectives[0]).toMatchObject({ marked: true, done: true })
    expect(w.mission!.destroyed.soldiers).toBe(1)
    expect(w.takeNotices()).toEqual([])
    w.step()
    expect(w.takeNotices()).toMatchObject([{ code: 1, result: 'won' }])
    expect(w.takeNotices()).toEqual([])
  })

  it("adds up the whole of each impact on an ally, not the soldiers'", () => {
    const w = make({ objectives: [objective('S')] })
    const a = w.unit('A')!
    a.energy!.current = 50
    w.impact(w.unit('S')!, { type: 3, power: 10, from: 'A' })
    w.impact(a, { type: 3, power: 30, from: 'S' })
    expect(w.events).toEqual([{ type: 'energy', who: 'A', lost: 30 }])
    // More than it had left, and once more while it dies.
    w.impact(a, { type: 3, power: 70, from: 'S' })
    w.impact(a, { type: 1, power: 200, from: null })
    expect([a.energy!.current, w.mission!.lost]).toEqual([0, 300])
    run(w, 40)
    expect(w.mission!.lost).toBe(300)
    // A commando is none of the soldiers.
    expect(w.mission!.destroyed.soldiers).toBe(0)
  })

  it('without a mission nothing is won or lost', () => {
    const w = world([beret(150)])
    w.impact(w.unit('A')!, { type: 1, power: 0, from: null })
    run(w, 200)
    expect([w.mission, w.takeNotices()]).toEqual([null, []])
  })
})
