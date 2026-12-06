import { describe, expect, it } from 'vitest'

import type { EntityRoute } from '@/formats/entities'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { formationPlace, placePoint, squadBehaviours, swapRows } from '../squad'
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

function squad(soldiers: [number, number][], at: [number, number] = [250, 550]) {
  const members = MEMBERS.slice(0, soldiers.length + 1)
  const behaviours = squadBehaviours(members, route, FORMATION)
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
    // Created ahead of the corporal, as the game does (FUN_0046aac0).
    const { w, members } = squad([
      [280, 570],
      [280, 530],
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

  it('catches up running when its place is far', () => {
    const { w } = squad([[100, 550]], [400, 550])
    w.step()
    w.step()
    const s = w.unit('S1')!
    expect(s.sequence).toBe('CORRE')
    expect(s.stepDistance).toBeGreaterThan(2.8)
    expect(s.stepDistance).toBeLessThanOrEqual(5 + 1e-9)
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
