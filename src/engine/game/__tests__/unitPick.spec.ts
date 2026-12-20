import { describe, expect, it } from 'vitest'

import type { EntitiesFile } from '@/formats/entities'
import type { WorldObject } from '@/sim/objects'
import type { Unit } from '@/sim/world'
import entities0000 from '@assets/missions/0000/entities.json'
import { worldToScreen } from '../../map/projection'
import {
  eyeAt,
  selectionBoxOf,
  shotOrders,
  targetAt,
  unitAt,
  type BoxOf,
  type PickBox,
} from '../unitPick'

const unit = (id: string, x: number, y: number) => ({ id, x, y, z: 0, radius: 10 }) as Unit

/** A sprite 20 wide and 44 high standing on the unit's point; a body lying, 24 high. */
const sprite: BoxOf<Unit> = (u): PickBox => {
  const [fx, fy] = worldToScreen(u.x, u.y, u.z)
  const height = u.death && u.death.phase !== 'dying' ? 24 : 44
  return { x: fx - 10, y: fy - height + 2, width: 20, height }
}
const noObjects: BoxOf<WorldObject> = () => null
const boxes = { units: sprite, objects: noObjects }

describe('unitAt', () => {
  const a = unit('A', 100, 100)
  const b = unit('B', 300, 100)
  const [fx, fy] = worldToScreen(100, 100)

  it('takes a tap inside its box: on the feet or on the body above them', () => {
    expect(unitAt([a, b], fx, fy, sprite)?.id).toBe('A')
    expect(unitAt([a, b], fx + 5, fy - 40, sprite)?.id).toBe('A')
  })

  it('misses beside the box, above it and below it, and what is not drawn', () => {
    expect(unitAt([a, b], fx + 20, fy - 20, sprite)).toBeNull()
    expect(unitAt([a, b], fx, fy - 50, sprite)).toBeNull()
    expect(unitAt([a, b], fx, fy + 10, sprite)).toBeNull()
    expect(unitAt([a, b], fx, fy, () => null)).toBeNull()
  })

  it('skips the units it is told to and, of several, takes the one in front (FUN_00618f60)', () => {
    expect(unitAt([a, b], fx, fy, sprite, (u) => u.id !== 'A')).toBeNull()
    const c = unit('C', 100, 130)
    const [, cy] = worldToScreen(100, 130)
    // In both boxes: C is in front (greater y), whichever comes first.
    expect(unitAt([a, c], fx, cy - 30, sprite)?.id).toBe('C')
    expect(unitAt([c, a], fx, cy - 30, sprite)?.id).toBe('C')
  })

  it("the truck takes the taps in its .BOXSELECCIONREL around its point, not in its sprite's", () => {
    const truck = (entities0000 as unknown as EntitiesFile).entities.find(
      (e) => e.token === 'CAMION',
    )!
    expect(selectionBoxOf(truck)).toEqual([-35, -35, 70, 60])
    const soldier = (entities0000 as unknown as EntitiesFile).entities.find(
      (e) => e.class === 'BICHO' && e.side === 'ALEMAN',
    )
    expect(soldier && selectionBoxOf(soldier)).toBeNull()
  })
})

describe('the eye and the verbs', () => {
  const soldier = (id: string, x: number, more: Partial<Unit> = {}) =>
    ({ ...unit(id, x, 100), vision: {}, death: null, holder: null, ...more }) as Unit
  const [fx, fy] = worldToScreen(100, 100)

  it('the eye shows a soldier that sees and is alive, never a dead one nor a commando', () => {
    const alive = soldier('A', 100)
    expect(eyeAt([alive], [], fx, fy - 20, sprite)?.id).toBe('A')
    expect(eyeAt([alive], [alive], fx, fy - 20, sprite)).toBeNull()
    const dead = soldier('B', 100, {
      vision: null,
      death: { phase: 'body', ticks: 0, sequence: 'MUERTE1', at: [100, 100, 0] },
    })
    expect(eyeAt([dead], [], fx, fy - 5, sprite)).toBeNull()
    // Still seeing in the tick it was hit: dying, the eye leaves it too.
    const dying = soldier('C', 100, {
      death: { phase: 'dying', ticks: 0, sequence: '', at: [100, 100, 0] },
    })
    expect(eyeAt([dying], [], fx, fy - 20, sprite)).toBeNull()
  })

  it('a verb aims at a body on the ground, low, but not at one carried on a back', () => {
    const body = soldier('B', 100, {
      vision: null,
      death: { phase: 'body', ticks: 0, sequence: 'MUERTE1', at: [100, 100, 0] },
    })
    expect(targetAt([body], fx, fy - 5, sprite)?.id).toBe('B')
    expect(targetAt([body], fx, fy - 40, sprite)).toBeNull()
    expect(targetAt([{ ...body, holder: 'COMANDO' } as Unit], fx, fy - 5, sprite)).toBeNull()
    expect(targetAt([soldier('A', 100)], fx, fy - 40, sprite)?.id).toBe('A')
  })
})

describe('a tap with the pistol out', () => {
  const commando = (id: string, x: number, out: boolean) =>
    ({
      ...unit(id, x, 100),
      death: null,
      holder: null,
      kit: { running: out ? 'PISTOLA' : null },
      verb: out ? { verb: 'PISTOLA', phase: 'hold' } : null,
    }) as unknown as Unit
  const soldier = (id: string, x: number) =>
    ({ ...unit(id, x, 100), death: null, holder: null, kit: null, verb: null }) as unknown as Unit

  it('is a shot from every selected commando with it out, at the body under it or the ground', () => {
    const a = commando('A', 100, true)
    const b = commando('B', 200, true)
    const c = commando('C', 300, false)
    const s = soldier('S', 400)
    const [sx, sy] = worldToScreen(400, 100)
    expect(shotOrders([a, b, c], [a, b, c, s], [], sx, sy - 20, [400, 100], boxes)).toEqual(
      ['A', 'B'].map((id) => ({
        type: 'verb',
        unit: id,
        verb: 'PISTOLA',
        target: { x: 400, y: 100, unit: 'S', object: null },
      })),
    )
    // At the ground.
    expect(shotOrders([a], [a, s], [], sx + 40, sy, [440, 100], boxes)[0]!).toMatchObject({
      target: { unit: null, object: null },
    })
  })

  it("is a shot with each one's weapon: the pistol or the submachine gun", () => {
    const a = commando('A', 100, true)
    const d = {
      ...commando('D', 200, false),
      kit: { running: 'METRALLETA' },
      verb: { verb: 'METRALLETA', phase: 'hold' },
    } as unknown as Unit
    const [sx, sy] = worldToScreen(440, 100)
    expect(
      shotOrders([a, d], [a, d], [], sx, sy, [440, 100], boxes).map(
        (o) => o.type === 'verb' && o.verb,
      ),
    ).toEqual(['PISTOLA', 'METRALLETA'])
  })

  it('at a fellow commando too, never at itself; and is no shot when none has it out', () => {
    const a = commando('A', 100, true)
    const b = commando('B', 200, true)
    const [ax, ay] = worldToScreen(100, 100)
    expect(
      shotOrders([a, b], [a, b], [], ax, ay - 20, [100, 100], boxes).map(
        (o) => o.type === 'verb' && o.target?.unit,
      ),
    ).toEqual([null, 'A'])
    expect(shotOrders([commando('C', 300, false)], [a], [], ax, ay, [100, 100], boxes)).toEqual([])
  })
})
