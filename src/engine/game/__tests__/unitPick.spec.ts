import { describe, expect, it } from 'vitest'

import type { Unit } from '@/sim/world'
import { worldToScreen } from '../../map/projection'
import { eyeAt, targetAt, unitAt } from '../unitPick'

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
