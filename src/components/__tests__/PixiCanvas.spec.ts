import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

import PixiCanvas from '../PixiCanvas.vue'
import { createEngine, type Engine } from '@/engine'

vi.mock('@/engine', () => ({ createEngine: vi.fn<typeof createEngine>() }))

function fakeEngine() {
  return { canvas: document.createElement('canvas'), destroy: vi.fn<() => void>() } satisfies Engine
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('PixiCanvas', () => {
  afterEach(() => {
    vi.mocked(createEngine).mockReset()
  })

  it('attaches the canvas once ready and destroys the engine on unmount', async () => {
    const engine = fakeEngine()
    vi.mocked(createEngine).mockResolvedValue(engine)

    const wrapper = mount(PixiCanvas, { attachTo: document.body })
    await flushPromises()
    expect(wrapper.element.contains(engine.canvas)).toBe(true)

    wrapper.unmount()
    await flushPromises()
    expect(engine.destroy).toHaveBeenCalledTimes(1)
  })

  it('waits for init and never attaches when unmounted before init finishes', async () => {
    const engine = fakeEngine()
    const init = deferred<Engine>()
    vi.mocked(createEngine).mockReturnValue(init.promise)

    const wrapper = mount(PixiCanvas, { attachTo: document.body })
    const host = wrapper.element as HTMLElement
    wrapper.unmount()
    await flushPromises()
    expect(engine.destroy).not.toHaveBeenCalled()

    init.resolve(engine)
    await flushPromises()
    expect(engine.destroy).toHaveBeenCalledTimes(1)
    expect(host.contains(engine.canvas)).toBe(false)
  })
})
