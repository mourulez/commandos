import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import App from '@/App.vue'
import { bus, type MapPositions } from '@/bridge/bus'
import { createEngine } from '@/engine'

vi.mock('@/engine', () => ({ createEngine: vi.fn<typeof createEngine>() }))
enableAutoUnmount(afterEach)

const positions: MapPositions = {
  width: 1000,
  height: 2000,
  commandos: [
    { token: 'A', at: [100, 200] },
    { token: 'B', at: [500, 1000] },
  ],
  objectives: [{ name: 'RADIOEXP', at: [250, 500] }],
  exit: [900, 1800],
}
const answer = () => bus.emit('engine:map-positions', positions)

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  vi.stubGlobal(
    'Audio',
    class {
      play = async () => {}
      pause() {}
    },
  )
  // Stand-in phrases: the screen shows whatever the mission's file says.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      blob: async () => new File([], url),
      json: async () => ({
        title: 'Título',
        date: 'fecha',
        place: 'lugar',
        objectives: [{ id: 'RADIOEXP', text: 'Primer objetivo' }],
        escape: 'Frase de huida',
        hints: ['Pista uno', 'Pista dos'],
        messages: { own: {}, common: {} },
      }),
    })),
  )
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL(blob: File) {
        return 'blob:' + blob.name
      }
      static override revokeObjectURL() {}
    },
  )
  vi.mocked(createEngine).mockImplementation(async () => {
    bus.emit('engine:ready')
    return { canvas: document.createElement('canvas'), destroy: () => {} }
  })
  bus.on('ui:map-positions', answer)
})

afterEach(() => {
  bus.off('ui:map-positions', answer)
  history.replaceState(null, '', '/')
})

type Click = (name: string) => Promise<void>
type Start = (click: Click, wrapper: ReturnType<typeof mount>) => Promise<void>

async function openMap(url = '/?nivel=1', begin?: Start) {
  history.replaceState(null, '', url)
  const wrapper = mount(App, {
    attachTo: document.body,
    global: {
      plugins: [createPinia()],
      stubs: { SquadPortraits: true, VerbStack: true, DebugPanel: true },
    },
  })
  const click = async (name: string) => {
    const button = wrapper
      .findAll('button')
      .find((b) => (b.attributes('aria-label') ?? b.text()) === name)
    if (!button) throw new Error('Missing button: ' + name)
    await button.trigger('click')
    await flushPromises()
  }
  await flushPromises()
  await begin?.(click, wrapper)
  await flushPromises()
  const pending: Promise<void>[] = []
  bus.emit('engine:prepare', (task) => pending.push(task))
  await Promise.all(pending)
  bus.emit('engine:map-loaded', { mission: '0000', tiles: 0, entities: 0 })
  await flushPromises()
  await click('Abrir menú de pausa')
  await click('Mapa y objetivos')
  return { wrapper, click }
}

const screen = () => document.querySelector('section.menu')?.getAttribute('aria-label')

describe('«Mapa y objetivos»', () => {
  it('shows the map, its marks where the engine says, the objectives and the hints', async () => {
    const { wrapper } = await openMap()

    expect(screen()).toBe('Mapa y objetivos')
    expect(wrapper.get('.map img').attributes('src')).toContain('0000/minimap')
    const marks = wrapper.findAll('.mark')
    expect(marks.map((m) => m.attributes('aria-label'))).toEqual([
      'Comando',
      'Comando',
      'Objetivo',
      'Punto de huida',
    ])
    expect(marks[0]!.attributes('style')).toContain('left: 10%; top: 10%;')
    expect(wrapper.get('[aria-label="Objetivos"]').text()).toContain('Primer')
    expect(wrapper.findAll('[aria-label="Pistas"] li')).toHaveLength(2)
    expect(document.activeElement?.textContent).toBe('Volver')
  })

  it('leaves the picture out if it does not load, and keeps the marks', async () => {
    const { wrapper } = await openMap()

    await wrapper.get('.map img').trigger('error')

    expect(wrapper.find('.map img').exists()).toBe(false)
    expect(wrapper.findAll('.mark')).toHaveLength(4)
  })

  it('does not take the level of a mission left behind when the browser goes forward', async () => {
    const { click } = await openMap('/', async (click, wrapper) => {
      await click('Jugar misión')
      await wrapper.get('[data-mission="2"]').trigger('click')
    })
    expect(location.search).toBe('?nivel=2')
    const moved = () =>
      new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))

    let arrived = moved()
    await click('Volver')
    await arrived
    await click('Menú principal')
    await click('Salir al menú')
    arrived = moved()
    history.forward()
    await arrived
    await flushPromises()
    expect(location.search).toBe('')

    if (screen() === 'Jugar misión') await click('Volver')
    await click('Nueva partida')
    expect(location.search).toBe('')
  })

  it('marks the objectives met', async () => {
    const { wrapper, click } = await openMap()
    expect(wrapper.find('li.met').exists()).toBe(false)
    await click('Volver')

    bus.emit('engine:objectives', [{ name: 'RADIOEXP', met: true }])
    await click('Mapa y objetivos')

    expect(wrapper.find('li.met [aria-label="Cumplido"]').exists()).toBe(true)
    expect(wrapper.find('.mark.objective.met').exists()).toBe(true)
  })

  it.each(['button', 'Escape', 'the back gesture'])(
    'goes back to the pause with %s, on its option, and the game stays paused',
    async (how) => {
      const resumed = vi.fn<() => void>()
      bus.on('ui:resume', resumed)
      const { click } = await openMap()

      if (how === 'button') await click('Volver')
      else if (how === 'Escape') {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
        await flushPromises()
      } else {
        window.dispatchEvent(new PopStateEvent('popstate'))
        await flushPromises()
      }

      expect(screen()).toBe('Pausa')
      expect(document.activeElement?.textContent).toBe('Mapa y objetivos')
      expect(resumed).not.toHaveBeenCalled()
      bus.off('ui:resume', resumed)
    },
  )
})
