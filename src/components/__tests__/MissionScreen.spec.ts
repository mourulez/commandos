import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import App from '@/App.vue'
import { bus, type MissionReport } from '@/bridge/bus'
import { createEngine } from '@/engine'
import { useUiStore } from '@/stores/ui'
import { ACCEPT_DELAY_MS, messageSize } from '../missionScreen'

vi.mock('@/engine', () => ({ createEngine: vi.fn<typeof createEngine>() }))
enableAutoUnmount(afterEach)

/** Each message is its code, so a test sees which one is shown. */
const CODES = ['GOVE', 'IAMU', 'ALOL', 'ALMU', 'NOES', 'NOOB', 'NOVE', 'IOK2']
const texts = {
  messages: {
    own: {},
    common: Object.fromEntries(CODES.map((code) => [code, `${code} uno\n${code} dos`])),
  },
}

const tracks: AudioTrackStub[] = []
class AudioTrackStub {
  play = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  pause = vi.fn<() => void>()
  loop = false
  ended = false
  volume = 1
  src: string
  constructor(src: string) {
    this.src = src
    tracks.push(this)
  }
}

const events: string[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(window, 'addEventListener')
  tracks.length = 0
  events.length = 0
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  vi.stubGlobal('Audio', AudioTrackStub)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      blob: async () => new File([], url),
      json: async () => texts,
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
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  history.replaceState(null, '', '/')
  bus.all.clear()
  vi.unstubAllGlobals()
  vi.mocked(createEngine).mockReset()
  Reflect.deleteProperty(document, 'hidden')
})

/** A level running, with the music already unlocked by a touch. */
async function play() {
  history.replaceState(null, '', '/?nivel=1')
  const destroy = vi.fn<() => void>()
  vi.mocked(createEngine).mockImplementation(async () => {
    bus.emit('engine:ready')
    return { canvas: document.createElement('canvas'), destroy }
  })
  const wrapper = mount(App, {
    attachTo: document.body,
    global: {
      plugins: [createPinia()],
      stubs: { SquadPortraits: true, VerbStack: true, DebugPanel: true },
    },
  })
  for (const name of ['ui:pause', 'ui:resume'] as const) bus.on(name, () => events.push(name))
  bus.on('ui:pause-menu', (open) => events.push(`menu ${open}`))
  await load()
  const listener = vi
    .mocked(window.addEventListener)
    .mock.calls.filter(([type]) => type === 'touchend')
    .pop()![1] as (event: Event) => void
  listener({ type: 'touchend', isTrusted: true } as Event)
  await flushPromises()

  const button = (name: string) => wrapper.findAll('button').find((b) => b.text() === name)
  const click = async (name: string) => {
    const found = button(name)
    if (!found) throw new Error('Missing button: ' + name)
    await found.trigger('click')
    await flushPromises()
  }
  const options = () => wrapper.findAll('.actions button').map((b) => b.text())
  return { wrapper, button, click, options, destroy }
}

async function load() {
  await flushPromises()
  const pending: Promise<void>[] = []
  bus.emit('engine:prepare', (task) => pending.push(task))
  await Promise.all(pending)
  bus.emit('engine:map-loaded', { mission: '0000', tiles: 1, entities: 1 })
  await flushPromises()
}

const count = { soldiers: 0, vehicles: 0, buildings: 0 }
function report(code: MissionReport['code']): MissionReport {
  const result = code === 1 ? 'won' : [3, 5, 8].includes(code) ? 'warning' : 'lost'
  return {
    code,
    result,
    score: { ticks: 1, parTicks: 1, lost: 0, commandos: 3, destroyed: count, total: count },
    stars: { time: 0, damage: 0, merits: 0 },
  }
}

async function announce(...codes: MissionReport['code'][]) {
  for (const code of codes) bus.emit('engine:mission', report(code))
  await flushPromises()
}

async function wait(ms = ACCEPT_DELAY_MS) {
  vi.advanceTimersByTime(ms)
  await flushPromises()
}

async function key(name: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: name, cancelable: true }))
  await flushPromises()
}

async function visibility(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
}

/** The lines of the message on screen. */
const message = (wrapper: Awaited<ReturnType<typeof play>>['wrapper']) =>
  wrapper.findAll('.message > *').map((line) => line.text())

const failureTracks = () => tracks.filter((track) => track.src.includes('FRACASO'))

describe('Mission screens', () => {
  it.each([
    [2, 'ALOL'],
    [4, 'ALMU'],
    [6, 'NOES'],
    [7, 'NOVE'],
  ] as const)('shows the defeat %i with %s and no way back', async (code, text) => {
    const { wrapper, options } = await play()
    await announce(code)
    expect(events).toEqual(['ui:pause', 'menu true'])
    expect(wrapper.get('h1').text()).toBe('GOVE uno\nGOVE dos')
    expect(message(wrapper)).toEqual([`${text} uno`, `${text} dos`])
    await wait()
    expect(options()).toEqual(['Reiniciar nivel', 'Menú principal'])
    expect(document.activeElement?.textContent).toBe('Reiniciar nivel')
    await key('Escape')
    await key('p')
    expect(wrapper.find('[aria-label="Pausa"]').exists()).toBe(false)
    expect(useUiStore().isPaused).toBe(true)
    expect(failureTracks()).toHaveLength(1)
    expect(failureTracks()[0]!.volume).toBe(0.75)
    expect(failureTracks()[0]!.loop).toBe(false)
  })

  it.each([
    [3, 'NOOB'],
    [5, 'NOES'],
  ] as const)('shows the warning %i with %s and goes on', async (code, text) => {
    const { wrapper, click, options } = await play()
    const mission = tracks[0]!
    await announce(code)
    expect(message(wrapper)).toEqual([`${text} uno`, `${text} dos`])
    expect(mission.pause).toHaveBeenCalledOnce()
    expect(failureTracks()[0]!.play).toHaveBeenCalledOnce()
    await wait()
    expect(options()).toEqual(['Continuar'])
    await click('Continuar')
    expect(events).toEqual(['ui:pause', 'menu true', 'menu false', 'ui:resume'])
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(wrapper.get('.ui-layer').isVisible()).toBe(true)
    expect(failureTracks()[0]!.pause).toHaveBeenCalledOnce()
    // The mission's music goes on where it was.
    expect(mission.play).toHaveBeenCalledTimes(2)
    expect(tracks).toHaveLength(2)
  })

  it('offers to continue or to restart, asking first, after the first death', async () => {
    const { wrapper, click, options, destroy } = await play()
    await announce(8)
    expect(message(wrapper)).toEqual(['IAMU uno', 'IAMU dos'])
    await wait()
    expect(options()).toEqual(['Continuar', 'Reiniciar nivel'])
    expect(document.activeElement?.textContent).toBe('Continuar')
    await key('ArrowDown')
    expect(document.activeElement?.textContent).toBe('Reiniciar nivel')
    await click('Reiniciar nivel')
    expect(wrapper.get('h1').text()).toBe('¿Reiniciar nivel?')
    expect(document.activeElement?.textContent).toBe('Cancelar')
    await key('Escape')
    expect(options()).toEqual(['Continuar', 'Reiniciar nivel'])
    expect(destroy).not.toHaveBeenCalled()
    await click('Reiniciar nivel')
    await click('Reiniciar')
    expect(destroy).toHaveBeenCalledOnce()
    expect(createEngine).toHaveBeenCalledTimes(2)
    expect(useUiStore().isPaused).toBe(false)
    await load()
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(events.filter((e) => e === 'ui:resume')).toEqual([])
  })

  it('takes nothing for the first 15 frames', async () => {
    const { wrapper, options } = await play()
    await announce(8)
    await wait(ACCEPT_DELAY_MS - 1)
    expect(options()).toEqual([])
    await key('Enter')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)
    await wait(1)
    expect(options()).toHaveLength(2)
  })

  it('shows the notices one after another, each with its wait and its track', async () => {
    const { wrapper, click, options } = await play()
    await announce(8, 4)
    expect(message(wrapper)[0]).toBe('IAMU uno')
    await wait()
    await click('Continuar')
    expect(message(wrapper)[0]).toBe('ALMU uno')
    expect(options()).toEqual([])
    expect(useUiStore().isPaused).toBe(true)
    expect(events).not.toContain('ui:resume')
    expect(failureTracks().map((t) => t.src.match(/FRACASO\d/)![0])).toEqual([
      'FRACASO1',
      'FRACASO2',
    ])
  })

  it('takes the three failure tracks by turns, across restarts', async () => {
    const { click } = await play()
    for (let i = 0; i < 4; i++) {
      await announce(4)
      await wait()
      await click('Reiniciar nivel')
      await load()
    }
    expect(failureTracks().map((t) => t.src.match(/FRACASO\d/)![0])).toEqual([
      'FRACASO1',
      'FRACASO2',
      'FRACASO3',
      'FRACASO1',
    ])
  })

  it('stays, stopped, when the page is hidden', async () => {
    const { wrapper, click } = await play()
    await announce(3)
    await wait()
    await visibility(true)
    expect(failureTracks()[0]!.pause).toHaveBeenCalledOnce()
    await click('Continuar')
    expect(events).not.toContain('ui:resume')
    await visibility(false)
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)
    expect(useUiStore().isPaused).toBe(true)
    expect(failureTracks()[0]!.play).toHaveBeenCalledTimes(2)
    await click('Continuar')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(useUiStore().isPaused).toBe(false)
  })

  it('shows the victory, quiet, with its two ways out', async () => {
    const { wrapper, click, options } = await play()
    await announce(1)
    expect(message(wrapper)).toEqual(['IOK2 uno', 'IOK2 dos'])
    await wait()
    expect(options()).toEqual(['Reiniciar nivel', 'Menú principal'])
    expect(failureTracks()).toEqual([])
    expect(tracks[0]!.pause).toHaveBeenCalledOnce()
    await click('Menú principal')
    expect(wrapper.get('h1').text()).toBe('Menú principal')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(useUiStore().isPaused).toBe(false)
    expect(location.search).toBe('')
  })
})

describe('messageSize', () => {
  it('keeps the size while the longest line fits, and shrinks it after', () => {
    expect(messageSize(['corta', 'x'.repeat(58)], 800, 0.47)).toBe(32)
    const narrow = messageSize(['x'.repeat(58)], 600, 1)
    expect(narrow).toBeLessThan(32)
    expect(narrow * 0.65 * 58).toBeLessThanOrEqual(600)
  })
})
