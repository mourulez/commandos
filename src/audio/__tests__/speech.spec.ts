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
