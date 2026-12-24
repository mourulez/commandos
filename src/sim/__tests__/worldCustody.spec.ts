// A commando detained by a patrol, in a world (docs/motor/detencion.md, §2 to §5 and the examples C,
// D and E of §8). Nobody detains yet: the test does, as the corporal will.

import { describe, expect, it } from 'vitest'

import type { EntityPatrolCombat } from '@/formats/entities'

import { CUSTODY, CUSTODY_STEP } from '../custody'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { GUN_MODE } from '../soldierGun'
import { SQUAD_STATE, squadBehaviours, TARGET_MODE } from '../squad'
import { World, type UnitInit } from '../world'
import {
  armed,
  barrel,
  BERET,
  beret,
  marine,
  run,
  sentry,
  soldier,
  SOLDIER_VISION,
  until,
} from './fixtures'

/** PATR_NORTE, but NONSTOP: the ones that arrest do not react to anything yet (`arrests`). */
const NORTH: EntityPatrolCombat = {
  corporalWeapon: 'METRALLETA',
  soldierWeapon: 'FUSIL',
  soldiersAttack: 5,
  tolerance: 100,
  distance: 200,
  reload: 15,
  nonstop: true,
  jail: null,
  home: null,
  exitPoints: [],
}
const C: [number, number] = [500, 500]

/** An open field 1000 × 1000, the patrol standing in it, facing east, and the commandos. */
function scene(commandos: UnitInit[], soldiers = 2, objects: Parameters<typeof barrel>[] = []) {
  const ids = ['C', 'S1', 'S2'].slice(0, soldiers + 1)
  const behaviours = squadBehaviours(ids, undefined, { columns: 2, formX: 40, formY: 30 }, NORTH)
  const places = [C, [C[0] - 75, C[1] - 20], [C[0] - 75, C[1] + 20]] as const
  const cells = Array.from({ length: 100 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const w = new World(
    buildNavMesh(gridSec(cells, 10, 10)),
    [
      ...ids.map((id, i) =>
        soldier(id, places[i]![0], places[i]![1], {
          angle: 0,
          behaviour: behaviours[i],
          vision: SOLDIER_VISION,
          watch: { sweep: 5, period: 20, elliptic: false },
          gun: { weapon: 0, reload: 15 },
        }),
      ),
      ...commandos,
    ],
    { objects: objects.map((o) => barrel(...o)) },
  )
  const squad = behaviours[0]!.squad!
  return {
    w,
    squad,
    targets: squad.memory.targets,
    /** As the corporal does: a target of his, detained. */
    detain(id: string) {
      const u = w.unit(id)!
      squad.memory.targets.push({
        id,
        mode: TARGET_MODE.watched,
        at: [u.x, u.y, u.z],
        by: [...C, 0],
        unseen: 0,
        changed: false,
      })
      w.setCustody(id, CUSTODY.detained, 'C')
      return u
    },
  }
}
const heard = (w: World) => w.takeSounds().map((s) => s.effect)

describe('a detained commando', () => {
  it('goes behind the corporal, and the soldiers leave him room (example C)', () => {
    const { w, squad, targets, detain } = scene([beret(300, 500)])
    const a = detain('A')
    w.step()
    expect(heard(w)).toEqual(['DETE'])
    expect(targets).toMatchObject([{ id: 'A', mode: TARGET_MODE.arrested }])
    expect(a.custody).toMatchObject({ mode: 2, owner: 'C', held: true, step: 1 })
    // Always at his own speed, whatever the patrol's.
    expect(a.custody.walk).toMatchObject({ speed: 2.5, follow: { across: 0, along: 30 } })
    run(w, 150)
    // DETE is said once.
    expect(heard(w)).toEqual([])
    expect(Math.abs(a.x - 470)).toBeLessThan(3)
    expect(Math.abs(a.y - 500)).toBeLessThan(3)
    expect(squad.memory.state).not.toBe(SQUAD_STATE.conflict)
    for (const [id, y] of [
      ['S1', 480],
      ['S2', 520],
    ] as const) {
      const s = w.unit(id)!
      expect(Math.abs(s.x - 425)).toBeLessThan(5)
      expect(Math.abs(s.y - y)).toBeLessThan(5)
    }
  })

  it('two at once go side by side (example C)', () => {
    const { w, detain } = scene([beret(300, 480), marine(300, 520)])
    const [a, b] = [detain('A'), detain('B')]
    run(w, 150)
    for (const [u, y] of [
      [a, 480],
      [b, 520],
    ] as const) {
      expect(Math.abs(u.x - 470)).toBeLessThan(3)
      expect(Math.abs(u.y - y)).toBeLessThan(3)
    }
  })

  it('is let alone by the patrol, the loose soldiers and the trail', () => {
    const { w, detain } = scene([
      { ...beret(400, 500), trail: true } as UnitInit,
      sentry('X', 700, 500),
    ])
    const a = detain('A')
    run(w, 100)
    const x = w.unit('X')!
    expect(x.sight?.seen).toContain('A')
    expect(x.brain).toMatchObject({ target: null, marked: null, deadEnemy: true })
    expect(a.energy).toEqual({ current: 100, max: 100 })
    for (const id of ['C', 'S1', 'S2']) expect(w.unit(id)!.gun?.mode).toBe(GUN_MODE.none)
    expect(w.trail).toEqual([])
  })

  it('stands up and lets go of what he was doing', () => {
    const { w, detain } = scene([beret(400, 500)])
    w.command({ type: 'crouch', unit: 'A', crouched: true })
    w.step()
    w.command({ type: 'moveTo', unit: 'A', x: 900, y: 500, run: false })
    run(w, 5)
    const a = detain('A')
    expect(a).toMatchObject({ crouched: false, path: [] })
    expect(a.kit!.verbs.filter((s) => !s.allowed).map((s) => s.id)).toEqual([
      'AGACHARSE',
      'LEVANTARSE',
    ])
  })

  it('puts down the barrel he carries', () => {
    const { w, detain } = scene([beret(400, 500)], 2, [['B1', 430, 500]])
    w.command({ type: 'use', unit: 'A', object: 'B1' })
    const o = w.object('B1')!
    until(w, () => o.holder === 'A')
    run(w, 10)
    detain('A')
    expect(o.holder).toBeNull()
  })
})

describe('he gets free (example E)', () => {
  it('with a tap on the ground: ATAK at once, he walks off, and all three draw', () => {
    const { w, squad, targets, detain } = scene([beret(440, 500)])
    const a = detain('A')
    run(w, 60)
    heard(w)
    w.command({ type: 'moveTo', unit: 'A', x: 470, y: 900, run: false })
    // Freed by the order and hostile by the review of the same tick (`World.step`: orders first).
    const from = a.y
    w.step()
    expect(heard(w)).toContain('ATAK')
    expect(a.custody).toMatchObject({ mode: CUSTODY.hostile, owner: 'C', held: false })
    expect(a.path.length).toBeGreaterThan(0)
    expect(targets).toMatchObject([{ id: 'A', mode: TARGET_MODE.attack }])
    expect(squad.memory.state).toBe(SQUAD_STATE.conflict)
    run(w, 4)
    expect(a.y).toBeGreaterThan(from)
    for (const id of ['C', 'S1', 'S2']) expect(w.unit(id)!.gun?.mode, id).not.toBe(GUN_MODE.none)
  })

  it('unseen for 5 ticks, he is forgotten, with no ATAK', () => {
    const { w, targets, detain } = scene([beret(440, 500)])
    const a = detain('A')
    run(w, 60)
    heard(w)
    a.unlisted = true
    run(w, 4)
    expect(targets).toMatchObject([{ mode: TARGET_MODE.arrested, unseen: 5 }])
    w.command({ type: 'moveTo', unit: 'A', x: 470, y: 900, run: false })
    w.step()
    expect(heard(w)).toEqual([])
    expect(targets).toEqual([])
    expect(a.custody).toMatchObject({ mode: CUSTODY.normal, owner: null, held: false })
  })

  it('not with a verb that needs no target, nor by standing up', () => {
    const { w, detain } = scene([beret(440, 500, 'A', armed(BERET))])
    const a = detain('A')
    run(w, 60)
    w.command({ type: 'crouch', unit: 'A', crouched: true })
    w.command({ type: 'stop', unit: 'A' })
    w.command({ type: 'verb', unit: 'A', verb: 'SEGNUELO' })
    w.step()
    expect(a.custody).toMatchObject({ mode: CUSTODY.detained, held: true })
    // The tap with a weapon out does.
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'PISTOLA',
      target: { x: 900, y: 100, unit: null, object: null },
    })
    w.step()
    expect(a.custody).toMatchObject({ mode: CUSTODY.hostile, held: false })
  })

  it('without anybody left in the patrol, or attacked with it', () => {
    const { w, targets, detain } = scene([beret(440, 500)])
    const a = detain('A')
    run(w, 60)
    heard(w)
    w.impact(w.unit('S1')!, { type: 1, power: 10, from: null })
    expect(heard(w)).toContain('ATAK')
    expect(a.custody.mode).toBe(CUSTODY.normal)
    expect(targets[0]!.mode).toBe(TARGET_MODE.attack)
    // The interface goes on taking him for a prisoner until the next tap.
    expect(a.custody.held).toBe(true)
  })
})

describe('the corporal dies', () => {
  it('the prisoner is the next one’s, and stands where he is', () => {
    const { w, detain } = scene([beret(100, 500)])
    const a = detain('A')
    run(w, 20)
    expect(a.path.length).toBeGreaterThan(0)
    w.impact(w.unit('C')!, { type: 1, power: 0, from: null })
    run(w, 3)
    expect(a.custody).toMatchObject({ mode: 2, owner: 'S1', step: CUSTODY_STEP.still })
    run(w, 40)
    // He is not told to follow it, 300 away: only the step he was giving.
    expect(a.path).toEqual([])
    expect(a.x).toBeLessThan(210)
  })

  it('with nobody after him, he is free', () => {
    const { w, detain } = scene([beret(440, 500)], 0)
    const a = detain('A')
    w.impact(w.unit('C')!, { type: 1, power: 0, from: null })
    run(w, 3)
    expect(a.custody).toMatchObject({ mode: CUSTODY.normal, owner: null })
  })
})

describe('a hostile commando', () => {
  it('alerts at once the soldier who sees him, and is let go with the target', () => {
    const { w } = scene([beret(300, 100), sentry('X', 700, 100), sentry('Y', 700, 140)], 0)
    const [a, x, y] = [w.unit('A')!, w.unit('X')!, w.unit('Y')!]
    run(w, 10)
    // Standing still, nobody is alerted.
    expect(a.custody.mode).toBe(CUSTODY.normal)
    expect([x.alert, y.alert]).toEqual([0, 0])
    w.command({ type: 'moveTo', unit: 'A', x: 330, y: 100, run: false })
    until(w, () => a.custody.mode === CUSTODY.hostile)
    // Only one of them has him (FUN_004dc210 asks for the normal mode).
    expect([x.brain!.marked, y.brain!.marked].filter((m) => m === 'A')).toHaveLength(1)
    expect(['X', 'Y']).toContain(a.custody.owner)
    a.unlisted = true
    run(w, 3)
    expect(a.custody).toMatchObject({ mode: CUSTODY.normal, owner: null })
    expect([x.brain!.marked, y.brain!.marked]).toEqual([null, null])
  })

  it('is free again when the one who had him dies', () => {
    const { w } = scene([beret(300, 100), sentry('X', 700, 100)], 0)
    const [a, x] = [w.unit('A')!, w.unit('X')!]
    run(w, 5)
    w.command({ type: 'moveTo', unit: 'A', x: 330, y: 100, run: false })
    until(w, () => a.custody.mode === CUSTODY.hostile)
    w.impact(x, { type: 1, power: 0, from: null })
    run(w, 2)
    expect(a.custody.mode).toBe(CUSTODY.normal)
  })
})
