import { afterEach, expect, it, vi } from 'vitest'

import { createBus } from '@/bridge/bus'
import { createSpeech } from '../speech'

afterEach(() => vi.unstubAllGlobals())

it('mutes the running Web Audio mix and removes its listener on teardown', () => {
  const output = { gain: { value: 1 }, connect: vi.fn<() => void>() }
  const destination = {}
  vi.stubGlobal(
    'AudioContext',
    class {
      destination = destination
      createGain() {
        return output
      }
      close() {
        return Promise.resolve()
      }
    },
  )
  const bus = createBus()
  const speech = createSpeech(bus)
  expect(output.connect).toHaveBeenCalledWith(destination)
  bus.emit('ui:sounds', false)
  expect(output.gain.value).toBe(0)
  bus.emit('ui:sounds', true)
  expect(output.gain.value).toBe(1)
  speech.destroy()
  bus.emit('ui:sounds', false)
  expect(output.gain.value).toBe(1)
})

it('freezes playback until resume, even when interacting with audio options', async () => {
  const suspend = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const resume = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended'
      suspend = suspend
      resume = resume
      createGain() {
        return { gain: { value: 1 }, connect() {} }
      }
      close() {
        return Promise.resolve()
      }
    },
  )
  const bus = createBus()
  const speech = createSpeech(bus)
  bus.emit('ui:pause')
  bus.emit('ui:pause')
  expect(suspend).toHaveBeenCalledOnce()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
  bus.emit('ui:sounds', false)
  bus.emit('ui:sounds', true)
  expect(resume).not.toHaveBeenCalled()
  bus.emit('ui:resume')
  expect(resume).toHaveBeenCalledOnce()
  await Promise.resolve()
  speech.destroy()
  bus.emit('ui:pause')
  expect(suspend).toHaveBeenCalledOnce()
})
