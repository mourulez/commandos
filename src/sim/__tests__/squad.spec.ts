import { describe, expect, it } from 'vitest'

import type { EntityRoute } from '@/formats/entities'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import {
  type CorporalMemory,
  formationPlace,
  type PlaceMemory,
  prisonerPlace,
  SQUAD_STATE,
  squadBehaviours,
  swapRows,
} from '../squad'
import { chaseFacing, placePoint } from '../walkOrder'
import { World, type Unit } from '../world'

const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: { name: 'ANDAR', frames: 8, directions: 8, distance: 33, duration: 0, loop: true },
  CORRE: { name: 'CORRE', frames: 8, directions: 8, distance: 55, duration: 0, loop: true },
  REPOSO: { name: 'REPOSO', frames: 1, directions: 8, distance: 0, duration: 2, loop: false },
}

const FORMATION = { columns: 2, formX: 40, formY: 30 }
const MEMBERS = ['C', 'S1', 'S2', 'S3']

/** An open field 1000 × 1000 in cells of 100. */
function field() {
  const cells = []
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) cells.push({ c, r })
  return buildNavMesh(gridSec(cells, 10, 10))
}

const route: EntityRoute = {
  name: 'R',
  type: 'PINGPONG',
  speed: 1.5,
  points: [
    { position: [250, 550, 0], wait: 0, angle: 0, speed: 1.5 },
    { position: [750, 550, 0], wait: 0, angle: 0, speed: 1.5 },
  ],
}

function squad(
  soldiers: [number, number][],
  at: [number, number] = [250, 550],
  path: EntityRoute = route,
) {
  const members = MEMBERS.slice(0, soldiers.length + 1)
  const behaviours = squadBehaviours(members, path, FORMATION)
  const w = new World(field(), [
    {
      id: 'C',
      anim: 'ALEGABAR',
      x: at[0],
      y: at[1],
      angle: 0,
      sequences: SEQUENCES,
      behaviour: behaviours[0],
    },
    ...soldiers.map(([x, y], i) => ({
      id: members[i + 1]!,
      anim: 'ALEGABAR',
      x,
      y,
      angle: 0,
      sequences: SEQUENCES,
      behaviour: behaviours[i + 1],
    })),
  ])
  return { w, members }
}

const place = (w: World, members: string[], i: number, initial: boolean) => {
  const p = formationPlace(i, members, FORMATION, initial)
  return placePoint(w.unit(p.ref)!, p)
}
const dist = (u: Unit, [x, y]: [number, number]) => Math.hypot(u.x - x, u.y - y)

describe('formationPlace', () => {
  it('starts in rows of columns behind the corporal, centred across', () => {
    expect(formationPlace(0, MEMBERS, FORMATION, true)).toEqual({
      ref: 'C',
      across: -20,
      along: 30,
    })
    expect(formationPlace(1, MEMBERS, FORMATION, true)).toEqual({ ref: 'C', across: 20, along: 30 })
    expect(formationPlace(2, MEMBERS, FORMATION, true)).toEqual({
      ref: 'C',
      across: -20,
      along: 60,
    })
  })

  it('walks in file: the first row behind the corporal, the rest behind the one in front', () => {
    expect(formationPlace(1, MEMBERS, FORMATION, false)).toEqual({
      ref: 'C',
      across: 20,
      along: 30,
    })
    expect(formationPlace(2, MEMBERS, FORMATION, false)).toEqual({
      ref: 'S1',
      across: 0,
      along: 30,
    })
  })

  it('with targets, whoever hangs from the corporal is one and a half FORMY farther', () => {
    const at = (i: number, initial: boolean) => formationPlace(i, MEMBERS, FORMATION, initial, true)
    expect(at(0, false)).toEqual({ ref: 'C', across: -20, along: 75 })
    expect(at(2, false)).toEqual({ ref: 'S1', across: 0, along: 30 })
    expect(at(2, true)).toEqual({ ref: 'C', across: -20, along: 105 })
    // PATR_ESTE: three in one column.
    const file = { ...FORMATION, columns: 1 }
    expect([0, 1, 2].map((i) => formationPlace(i, MEMBERS, file, true, true).along)).toEqual([
      75, 105, 135,
    ])
  })

  it('has the prisoners right behind him, spread over FORMX (FUN_00550290)', () => {
    const across = (n: number) =>
      Array.from({ length: n }, (_, i) => prisonerPlace('C', i, n, FORMATION).across)
    expect(prisonerPlace('C', 0, 1, FORMATION)).toEqual({ ref: 'C', across: 0, along: 30 })
    expect(across(2)).toEqual([-20, 20])
    expect(across(3)).toEqual([-20, 0, 20])
  })

  it('puts the place to the right of and behind its reference', () => {
    const ref = { x: 100, y: 100, angle: 0 } as Unit
    // Facing east: behind is west, the right is south (+y).
    const [x, y] = placePoint(ref, { ref: 'C', across: 20, along: 30 })
    expect(x).toBeCloseTo(70)
    expect(y).toBeCloseTo(120)
  })
})

describe('A patrol', () => {
  it('waits at the start until the soldiers reach their places, then sets off', () => {
    // Created ahead of the corporal, as the game does (FUN_0046aac0), and wide of it: a soldier
    // that walks through the corporal standing pushes him (phase 0x10), and his places with him.
    const { w, members } = squad([
      [280, 510],
      [280, 590],
    ])
    const c = w.unit('C')!
    let setOff = -1
    for (let t = 1; t <= 120 && setOff < 0; t++) {
      w.step()
      if (c.x > 250 + 1e-6) setOff = t
    }
    expect(setOff).toBeGreaterThan(1)
    expect(setOff).toBeLessThanOrEqual(82)
    for (const [i, id] of ['S1', 'S2'].entries()) {
      expect(dist(w.unit(id)!, place(w, members, i, true))).toBeLessThan(6)
    }
  })

  it('gathering, each place goes to whoever is nearest every 10 ticks (FUN_00550c80)', () => {
    // Each one on the other's side of the corporal, and behind him: they need not cross.
    const { w } = squad([
      [150, 590],
      [150, 510],
    ])
    const m = w.unit('C')!.behaviour!.memory as CorporalMemory
    for (let t = 0; t < 9; t++) w.step()
    expect(m.order).toEqual(['S1', 'S2'])
    w.step()
    expect(m.order).toEqual(['S2', 'S1'])
    expect((w.unit('S2')!.behaviour!.memory as PlaceMemory).walk.follow).toMatchObject({
      across: -20,
    })
  })

  it('goes first to its point of the route, from more than 10 away; at 10 it just goes on', () => {
    const states = (x: number) => {
      const { w } = squad([[x - 40, 550]], [x, 550])
      const m = w.unit('C')!.behaviour!.memory as CorporalMemory
      const seen = new Set<number>()
      let speed = 0
      for (let t = 0; t < 60; t++) {
        w.step()
        seen.add(m.state)
        if (m.state === SQUAD_STATE.back) speed = Math.max(speed, w.unit('C')!.stepDistance)
      }
      return { seen: [...seen], speed }
    }
    // Off it he walks at twice 1.25, with AcpAndar.
    const far = states(320)
    expect(far.seen).toEqual([SQUAD_STATE.gather, SQUAD_STATE.back, SQUAD_STATE.route])
    expect(far.speed).toBeCloseTo(2.5)
    expect(states(260).seen).toEqual([SQUAD_STATE.gather, SQUAD_STATE.route])
  })

  it('keeps the soldiers in file behind the corporal while it walks its route', () => {
    const { w, members } = squad([
      [220, 530],
      [220, 570],
      [190, 530],
    ])
    const c = w.unit('C')!
    let worst = 0
    for (let t = 1; t <= 300; t++) {
      w.step()
      if (t > 120) {
        for (const [i, id] of ['S1', 'S2', 'S3'].entries())
          worst = Math.max(worst, dist(w.unit(id)!, place(w, members, i, false)))
      }
    }
    expect(c.x).toBeGreaterThan(400)
    // They lag a few units behind their places, never far.
    expect(worst).toBeLessThan(15)
  })

  it('catches up running when its place is far, at twice its follow speed at most', () => {
    const { w } = squad([[100, 550]], [400, 550])
    w.step()
    w.step()
    const s = w.unit('S1')!
    expect(s.sequence).toBe('CORRE')
    // The simulator speeds it up: 0.8, then 0.96 of the step asked (SimPeaton method 15).
    expect(s.stepDistance).toBeCloseTo(0.96 * 3.5)
    for (let i = 0; i < 4; i++) w.step()
    // The follow speed is the corporal's (1.25 while they gather, FUN_0054ac80) plus 0.5.
    expect(s.stepDistance).toBeCloseTo(3.5)
  })

  it('turns a corner without running: the places swing round 2° a tick (FUN_0053efe0)', () => {
    const corner: EntityRoute = {
      name: 'R',
      type: 'STOPPED',
      speed: 1.5,
      points: [
        { position: [250, 350, 0], wait: 0, angle: 0, speed: 1.5 },
        { position: [550, 350, 0], wait: 0, angle: 0, speed: 1.5 },
        { position: [550, 750, 0], wait: 0, angle: 0, speed: 1.5 },
      ],
    }
    const { w } = squad(
      [
        [220, 330],
        [220, 370],
      ],
      [250, 350],
      corner,
    )
    const c = w.unit('C')!
    const runs: string[] = []
    let turned = -1
    for (let t = 1; t <= 500; t++) {
      w.step()
      if (turned < 0 && Math.abs(c.angle - 90) < 1) turned = t
      for (const id of ['S1', 'S2'])
        if (t > 90 && w.unit(id)!.sequence === 'CORRE') runs.push(`${id}@${t}`)
    }
    expect(turned).toBeGreaterThan(0)
    expect(c.y).toBeGreaterThan(550)
    expect(runs).toEqual([])
  })
})

describe('chaseFacing', () => {
  it('turns 2° towards the facing, the short way round', () => {
    expect(chaseFacing(0, 90)).toBe(2)
    expect(chaseFacing(90, 0)).toBe(88)
    expect(chaseFacing(10, 350)).toBe(8)
    expect(chaseFacing(1, 270)).toBe(359)
  })

  it('takes the facing once it is nearer than 2°', () => {
    expect(chaseFacing(0, 1.5)).toBe(1.5)
    expect(chaseFacing(359, 0.5)).toBe(0.5)
  })
})

describe('swapRows', () => {
  it('reverses the soldiers of every row, the last one maybe shorter', () => {
    const order = ['A', 'B', 'C', 'D', 'E']
    swapRows(order, 2)
    expect(order).toEqual(['B', 'A', 'D', 'C', 'E'])
  })

  it('does nothing with a single column', () => {
    const order = ['A', 'B']
    swapRows(order, 1)
    expect(order).toEqual(['A', 'B'])
  })
})

describe('A patrol turning round', () => {
  it('keeps each soldier on its side of the march: the rows swap (FUN_00549430)', () => {
    // Facing east, S1 goes on the left (north, y < 550) and S2 on the right (south).
    const { w } = squad([
      [220, 530],
      [220, 570],
    ])
    const c = w.unit('C')!
    const sides = { S1: new Set<number>(), S2: new Set<number>() }
    let turnedBack = false
    for (let t = 1; t <= 900; t++) {
      w.step()
      if (t > 100 && Math.abs(c.angle - 180) < 1) turnedBack = true
      for (const id of ['S1', 'S2'] as const) {
        const dy = w.unit(id)!.y - 550
        if (t > 90 && Math.abs(dy) > 5) sides[id].add(Math.sign(dy))
      }
    }
    expect(turnedBack).toBe(true)
    expect([...sides.S1]).toEqual([-1])
    expect([...sides.S2]).toEqual([1])
  })
})
