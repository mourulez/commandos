import { describe, expect, it } from 'vitest'

import type { Unit } from '@/sim/world'
import { worldToScreen } from '../../map/projection'
import { unitAt } from '../unitPick'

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
