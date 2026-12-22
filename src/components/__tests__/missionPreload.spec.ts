import { afterEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import { bus } from '@/bridge/bus'
import SquadPortraits from '../SquadPortraits.vue'
import VerbStack from '../VerbStack.vue'

enableAutoUnmount(afterEach)
afterEach(() => {
  bus.all.clear()
  vi.unstubAllGlobals()
})

it('waits for the squad, energy bar and even icons outside the initial selection', async () => {
  let finishPortrait!: () => void
  let finishIcon!: () => void
  const portrait = new Promise<void>((resolve) => (finishPortrait = resolve))
  const icon = new Promise<void>((resolve) => (finishIcon = resolve))
  const decoded: string[] = []
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('innerHeight', 240)
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      decode() {
        decoded.push(this.src)
        if (this.src.includes('COMANDO.png')) return portrait
        if (this.src.includes('IT_PISTOLA')) return icon
        return Promise.resolve()
      }
    },
  )
  const global = { plugins: [createPinia()] }
  mount(SquadPortraits, { global })
  mount(VerbStack, { global })
  bus.emit('engine:squad', [
    { token: 'green', name: 'COMANDO', selected: false, crouched: false, energy: 1, maxEnergy: 1 },
  ])
  const tasks: Promise<void>[] = []
  bus.emit('engine:prepare', (task) => tasks.push(task))
  const ready = vi.fn<() => void>()
  const complete = Promise.all(tasks).then(ready)
  await flushPromises()
  expect(decoded.some((url) => url.includes('sangre.png'))).toBe(true)
  expect(ready).not.toHaveBeenCalled()
  finishPortrait()
  await flushPromises()
  expect(ready).not.toHaveBeenCalled()
  finishIcon()
  await complete
  expect(ready).toHaveBeenCalledOnce()
})
