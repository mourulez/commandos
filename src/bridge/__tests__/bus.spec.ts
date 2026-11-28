import { describe, it, expect, vi } from 'vitest'

import { createBus } from '../bus'

describe('bridge bus', () => {
  it('delivers events to their subscribers only', () => {
    const bus = createBus()
    const onPause = vi.fn<() => void>()
    const onResume = vi.fn<() => void>()
    bus.on('ui:pause', onPause)
    bus.on('ui:resume', onResume)

    bus.emit('ui:pause')

    expect(onPause).toHaveBeenCalledTimes(1)
    expect(onResume).not.toHaveBeenCalled()
  })

  it('stops delivering after off()', () => {
    const bus = createBus()
    const onReady = vi.fn<() => void>()
    bus.on('engine:ready', onReady)
    bus.off('engine:ready', onReady)

    bus.emit('engine:ready')

    expect(onReady).not.toHaveBeenCalled()
  })
})
