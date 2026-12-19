import { describe, expect, it } from 'vitest'

import type { EntityRoute, RoutePoint } from '@/formats/entities'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { patrolRoute } from '../patrol'
import { World } from '../world'

const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: { name: 'ANDAR', frames: 8, directions: 8, distance: 33, duration: 0, loop: true },
  REPOSO: { name: 'REPOSO', frames: 3, directions: 8, distance: 0, duration: 6, loop: false },
}

/** A strip of ground x 0…1000, y 0…100. */
const mesh = () =>
  buildNavMesh(
    gridSec(
      Array.from({ length: 10 }, (_, c) => ({ c, r: 0, typeId: 0 })),
      10,
      1,
    ),
  )

const point = (x: number, extra: Partial<RoutePoint> = {}): RoutePoint => ({
  position: [x, 50, 0],
  wait: 0,
  angle: 0,
  speed: 2,
  ...extra,
})

function patrolling(route: EntityRoute) {
  const x = route.points[0]!.position[0]
  const w = new World(mesh(), [
    {
      id: 'P',
      anim: 'ALEMAN2',
      x,
      y: 50,
      angle: 0,
      sequences: SEQUENCES,
      behaviour: patrolRoute(route),
    },
  ])
  return { w, p: w.unit('P')! }
}

/**
 * The x of each point where the soldier turned around or stopped, over `ticks`. It takes a point
 * as reached within 2 (GOTO_REACH) and the simulator carries it on a little: a turn is within 2 of
 * its point.
 */
function turns(w: World, ticks: number) {
  const p = w.units[0]!
  const out: number[] = []
  let last = p.x
  let dir = 0
  for (let i = 0; i < ticks; i++) {
    w.step()
    const d = Math.sign(p.x - last)
    if (d !== 0 && dir !== 0 && d !== dir) out.push(Math.round(last))
    if (d !== 0) dir = d
    last = p.x
  }
  return out
}

/** Each turn within 2 of its point, in order. */
function expectNear(actual: number[], expected: number[]) {
  expect(actual.length).toBe(expected.length)
  actual.forEach((x, i) => expect(Math.abs(x - expected[i]!)).toBeLessThan(2))
}

describe('patrolRoute', () => {
  it('goes there and back on a PINGPONG route, at the route speed', () => {
    const { w, p } = patrolling({
      name: 'R',
      type: 'PINGPONG',
      speed: 2,
      points: [point(150), point(350), point(550)],
    })
    for (let i = 0; i < 7; i++) w.step()
    // Up to speed after the first ticks (0.8·2, 0.96·2…).
    expect(p.stepDistance).toBeCloseTo(2)
    expect(p.sequence).toBe('ANDAR')
    expectNear(turns(w, 1000), [550, 150, 550, 150])
  })

  it('starts again from the first point on a LOOP route', () => {
    const { w, p } = patrolling({
      name: 'R',
      type: 'LOOP',
      speed: 2,
      points: [point(150), point(350)],
    })
    const seen: number[] = []
    for (let i = 0; i < 400; i++) {
      w.step()
      if (p.path.length === 0) seen.push(p.x)
    }
    // Only ever at rest near one of its two points.
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((x) => Math.abs(x - 150) < 2 || Math.abs(x - 350) < 2)).toBe(true)
    expect(seen.some((x) => Math.abs(x - 150) < 2)).toBe(true)
    expect(seen.some((x) => Math.abs(x - 350) < 2)).toBe(true)
  })

  it('walks each leg at the speed of the point it goes to; back on a PINGPONG, of the one it leaves', () => {
    const { w, p } = patrolling({
      name: 'R',
      type: 'PINGPONG',
      speed: 2,
      points: [point(150, { speed: 1 }), point(450, { speed: 3 })],
    })
    const speeds = new Set<number>()
    for (let i = 0; i < 400; i++) {
      w.step()
      // Away from both ends: leaving out the braking at the end of a leg.
      if (p.x > 200 && p.x < 400) speeds.add(Math.round(p.stepDistance * 10) / 10)
    }
    // To the second point at its 3; back to the first, also at 3 (the point it leaves).
    expect(speeds).toEqual(new Set([3]))
  })

  it('on a point with ESPERA and ANGULO, turns to the angle and stands still the wait', () => {
    const { w, p } = patrolling({
      name: 'R',
      type: 'PINGPONG',
      speed: 2,
      points: [point(150), point(210, { wait: 125, angle: 30 })],
    })
    let arrived = -1
    let arrivedAt = 0
    let left = -1
    let last = p.x
    // What it looks like while it stands on the point, after the tick it turns.
    const standing = new Set<string>()
    for (let i = 1; i <= 300; i++) {
      w.step()
      // The tick the motor reports the point, within 2 of it (GOTO_REACH).
      if (arrived < 0 && i > 1 && p.path.length === 0) {
        arrived = i
        arrivedAt = p.x
      }
      if (arrived > 0 && left < 0 && p.x < last - 1e-6) left = i
      if (arrived > 0 && left < 0 && i > arrived + 1) standing.add(`${p.angle} ${p.sequence}`)
      last = p.x
    }
    expect(Math.abs(arrivedAt - 210)).toBeLessThan(2)
    expect([...standing]).toEqual(['30 REPOSO'])
    // The point reported, a tick to turn, one to take the wait, 125 counted down, one to set off
    // with the first step of the way back.
    expect(left - arrived).toBe(125 + 3)
  })

  it('walks a leg straight to its point, without A*: through a gap too narrow for a route', () => {
    // Ground x 0…420, y 0…100 in cells of 20, with a wall across x 200…220 but for a gap of 20 at
    // y 40…60: it can be walked, but with 11 of clearance at each end it is no route portal.
    const cells = []
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 21; c++) if (c !== 10 || r === 2) cells.push({ c, r, typeId: 0 })
    const w = new World(buildNavMesh(gridSec(cells, 21, 5, 20)), [
      {
        id: 'P',
        anim: 'ALEMAN2',
        x: 50,
        y: 50,
        angle: 0,
        radius: 5,
        sequences: SEQUENCES,
        behaviour: patrolRoute({
          name: 'R',
          type: 'PINGPONG',
          speed: 2,
          points: [point(50), point(370)],
        }),
      },
    ])
    const p = w.unit('P')!
    expectNear(turns(w, 600), [370, 50, 370])
    expect(p.route).toBeNull()
  })

  it('stays on its last point on a STOPPED route', () => {
    const { w, p } = patrolling({
      name: 'R',
      type: 'STOPPED',
      speed: 2,
      points: [point(150), point(250)],
    })
    for (let i = 0; i < 200; i++) w.step()
    expect(Math.abs(p.x - 250)).toBeLessThan(2)
    expect(p.path).toEqual([])
    // At rest.
    const x = p.x
    for (let i = 0; i < 20; i++) w.step()
    expect(p.x).toBe(x)
  })
})
