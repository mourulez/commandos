import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import App from '@/App.vue'
import { bus, type MissionReport } from '@/bridge/bus'
import { createEngine } from '@/engine'
import { useUiStore } from '@/stores/ui'
import { menuFontSize, menuGrid } from '../menuGrid'
import { ACCEPT_DELAY_MS, LETTER_EMS, MESSAGE_MIN_PIXELS, messageSize } from '../missionScreen'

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
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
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
  const options = () => wrapper.findAll('[data-actions] button').map((b) => b.text())
  return { wrapper, button, click, options, destroy }
}

async function load(mission = '0000') {
  await flushPromises()
  const pending: Promise<void>[] = []
  bus.emit('engine:prepare', (task) => pending.push(task))
  await Promise.all(pending)
  bus.emit('engine:map-loaded', { mission, tiles: 1, entities: 1 })
  await flushPromises()
}

const count = { soldiers: 0, vehicles: 0, buildings: 0 }
function report(code: MissionReport['code'], stars = 0): MissionReport {
  const result = code === 1 ? 'won' : [3, 5, 8].includes(code) ? 'warning' : 'lost'
  return {
    code,
    result,
    score: { ticks: 1, parTicks: 1, lost: 0, commandos: 3, destroyed: count, total: count },
    stars: { time: stars, damage: stars, merits: stars },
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
    expect(events).toEqual(['ui:pause', 'menu true', 'ui:resume', 'menu false'])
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

  it('shows the score of the victory, with its music and its ways on', async () => {
    const { wrapper, click, options } = await play()
    bus.emit('engine:mission', {
      ...report(1, 3),
      score: {
        ...report(1).score,
        destroyed: { soldiers: 7, vehicles: 1, buildings: 2 },
      },
    })
    await flushPromises()
    expect(message(wrapper)).toEqual(['IOK2 uno', 'IOK2 dos'])
    expect(wrapper.findAll('.loss .value').map((v) => v.text())).toEqual(['7', '1', '2'])
    expect(wrapper.findAll('[role="img"]').map((v) => v.attributes('aria-label'))).toEqual([
      'Tiempo de misión: 3 de 3',
      'Daño recibido: 3 de 3',
      'Mérito de la misión: 3 de 3',
      'Mérito: 3 de 5',
    ])
    expect(wrapper.get('.name').text()).toBe('Cabo furriel')
    // Every row has its places, the ones not earned faint.
    expect(wrapper.findAll('[role="img"]').map((v) => v.findAll('img').length)).toEqual([
      3, 3, 3, 5,
    ])
    expect(wrapper.findAll('[role="img"] img.empty')).toHaveLength(2)
    expect(wrapper.find('.promotion').exists()).toBe(false)
    await wait()
    expect(options()).toEqual(['Siguiente misión', 'Reiniciar nivel', 'Menú principal'])
    expect(document.activeElement?.textContent).toBe('Siguiente misión')
    await key('ArrowRight')
    expect(document.activeElement?.textContent).toBe('Reiniciar nivel')
    expect(failureTracks()).toEqual([])
    const music = tracks.filter((t) => t.src.includes('FELIZ1'))
    expect(music).toHaveLength(1)
    expect(music[0]!.loop).toBe(false)
    expect(music[0]!.volume).toBe(0.75)
    expect(tracks[0]!.pause).toHaveBeenCalledOnce()
    await click('Menú principal')
    expect(wrapper.get('h1').text()).toBe('Menú principal')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(useUiStore().isPaused).toBe(false)
    expect(location.search).toBe('')
  })

  it('goes on to the next mission, carries the merits and does not add a replay', async () => {
    const { wrapper, click, options, destroy } = await play()
    const total = () => JSON.parse(localStorage.getItem('commandos.campaign')!).after
    for (let i = 0; i < 2; i++) {
      await announce(1)
      bus.emit('engine:mission', report(1))
      await flushPromises()
      await wait()
      await click('Reiniciar nivel')
      await load()
    }
    bus.emit('engine:mission', report(1, 3))
    await flushPromises()
    await wait()
    await click('Siguiente misión')
    expect(location.search).toBe('?nivel=2')
    await load('0001')
    bus.emit('engine:mission', report(1, 3))
    await flushPromises()
    await wait()
    // 3 and 3 merits: the sixth gives the next rank. There is no third mission yet.
    expect(total()).toEqual({ 1: 3, 2: 6 })
    expect(wrapper.get('.name').text()).toBe('Cabo')
    expect(wrapper.get('.promotion').text()).toBe('Ascendido a')
    expect(options()).toEqual(['Reiniciar nivel', 'Menú principal'])
    await click('Reiniciar nivel')
    expect(location.search).toBe('?nivel=2')
    await load('0001')
    bus.emit('engine:mission', report(1, 1))
    await flushPromises()
    expect(total()).toEqual({ 1: 3, 2: 4 })
    expect(destroy).toHaveBeenCalledTimes(4)
  })

  it('does not stay paused when a new engine drops the notice (HMR)', async () => {
    const { wrapper } = await play()
    await announce(3)
    bus.emit('engine:ready')
    await flushPromises()
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(useUiStore().isPaused).toBe(false)
    expect(events[events.length - 1]).not.toBe('ui:pause')
  })

  it('takes the place of the pause menu when an end arrives with it open', async () => {
    const { wrapper, click, options } = await play()
    await wrapper.get('[aria-label="Abrir menú de pausa"]').trigger('click')
    expect(wrapper.get('h1').text()).toBe('Pausa')
    await announce(3)
    expect(wrapper.find('[aria-label="Pausa"]').exists()).toBe(false)
    await wait()
    expect(options()).toEqual(['Continuar'])
    await click('Continuar')
    // The pause was the menu's: the game goes on.
    expect(useUiStore().isPaused).toBe(false)
    expect(events).toContain('ui:resume')
  })

  it('fetches the music of the ends once the game is running', async () => {
    await play()
    const fetched = vi.mocked(fetch).mock.calls.map(([url]) => String(url))
    for (const name of ['FRACASO1', 'FRACASO3', 'FELIZ1', 'FELIZ3'])
      expect(fetched.filter((url) => url.includes(name))).toHaveLength(1)
    await announce(4)
    expect(failureTracks()[0]!.src).toMatch(/^blob:.*FRACASO1/)
  })
})

describe('messageSize', () => {
  const long = 'x'.repeat(58)
  const sizes = [
    [568, 320, 2],
    [667, 375, 2],
    [800, 360, 3],
    [1920, 1080, 1],
  ] as const

  it.each(sizes)('fits the longest line at %i x %i, minimum letters included', (w, h, ratio) => {
    const grid = menuGrid({ width: w, height: h, pixelRatio: ratio, coarse: w < 1000 })
    const size = messageSize(['corta', long], w, grid)
    const css = menuFontSize(size, grid, MESSAGE_MIN_PIXELS) * grid.pixel
    expect(css * LETTER_EMS * long.length).toBeLessThanOrEqual(w)
    expect(size).toBeLessThanOrEqual(32)
  })
})
