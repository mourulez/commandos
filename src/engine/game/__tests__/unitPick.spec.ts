import { describe, expect, it } from 'vitest'

import type { Unit } from '@/sim/world'
import { worldToScreen } from '../../map/projection'
import { eyeAt, shotOrders, targetAt, unitAt } from '../unitPick'

const unit = (id: string, x: number, y: number) => ({ id, x, y, z: 0, radius: 10 }) as Unit

describe('unitAt', () => {
  const a = unit('A', 100, 100)
  const b = unit('B', 300, 100)
  const [fx, fy] = worldToScreen(100, 100)

  it('takes a tap on the feet or on the body above them', () => {
    expect(unitAt([a, b], fx, fy)?.id).toBe('A')
    expect(unitAt([a, b], fx + 5, fy - 40)?.id).toBe('A')
  })

  it('misses beside the body, above its head and below its feet', () => {
    expect(unitAt([a, b], fx + 20, fy - 20)).toBeNull()
    expect(unitAt([a, b], fx, fy - 50)).toBeNull()
    expect(unitAt([a, b], fx, fy + 10)).toBeNull()
  })

  it('skips the units it is told to and picks the nearest middle among the rest', () => {
    expect(unitAt([a, b], fx, fy, (u) => u.id !== 'A')).toBeNull()
    const c = unit('C', 100, 130)
    const [, cy] = worldToScreen(100, 130)
    expect(unitAt([a, c], fx, cy - 22)?.id).toBe('C')
  })
})

describe('the eye and the verbs', () => {
  const soldier = (id: string, x: number, more: Partial<Unit> = {}) =>
    ({ ...unit(id, x, 100), vision: {}, death: null, holder: null, ...more }) as Unit
  const [fx, fy] = worldToScreen(100, 100)

  it('the eye shows a soldier that sees and is alive, never a dead one nor a commando', () => {
    const alive = soldier('A', 100)
    expect(eyeAt([alive], [], fx, fy - 20)?.id).toBe('A')
    expect(eyeAt([alive], [alive], fx, fy - 20)).toBeNull()
    const dead = soldier('B', 100, {
      vision: null,
      death: { phase: 'body', ticks: 0, sequence: 'MUERTE1', at: [100, 100, 0] },
    })
    expect(eyeAt([dead], [], fx, fy - 5)).toBeNull()
    // Still seeing in the tick it was hit: dying, the eye leaves it too.
    const dying = soldier('C', 100, {
      death: { phase: 'dying', ticks: 0, sequence: '', at: [100, 100, 0] },
    })
    expect(eyeAt([dying], [], fx, fy - 20)).toBeNull()
  })

  it('a verb aims at a body on the ground, low, but not at one carried on a back', () => {
    const body = soldier('B', 100, {
      vision: null,
      death: { phase: 'body', ticks: 0, sequence: 'MUERTE1', at: [100, 100, 0] },
    })
    expect(targetAt([body], fx, fy - 5)?.id).toBe('B')
    expect(targetAt([body], fx, fy - 40)).toBeNull()
    expect(targetAt([{ ...body, holder: 'COMANDO' } as Unit], fx, fy - 5)).toBeNull()
    expect(targetAt([soldier('A', 100)], fx, fy - 40)?.id).toBe('A')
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
    expect(shotOrders([a, b, c], [a, b, c, s], [], sx, sy - 20, [400, 100])).toEqual(
      ['A', 'B'].map((id) => ({
        type: 'verb',
        unit: id,
        verb: 'PISTOLA',
        target: { x: 400, y: 100, unit: 'S', object: null },
      })),
    )
    // At the ground.
    expect(shotOrders([a], [a, s], [], sx + 40, sy, [440, 100])[0]!).toMatchObject({
      target: { unit: null, object: null },
    })
  })

  it('at a fellow commando too, never at itself; and is no shot when none has it out', () => {
    const a = commando('A', 100, true)
    const b = commando('B', 200, true)
    const [ax, ay] = worldToScreen(100, 100)
    expect(
      shotOrders([a, b], [a, b], [], ax, ay - 20, [100, 100]).map(
        (o) => o.type === 'verb' && o.target?.unit,
      ),
    ).toEqual([null, 'A'])
    expect(shotOrders([commando('C', 300, false)], [a], [], ax, ay, [100, 100])).toEqual([])
  })
})
