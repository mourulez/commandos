import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import App from '@/App.vue'
import { bus } from '@/bridge/bus'
import { createEngine } from '@/engine'
import { useUiStore } from '@/stores/ui'

vi.mock('@/engine', () => ({ createEngine: vi.fn<typeof createEngine>() }))
enableAutoUnmount(afterEach)

const play = vi.fn<() => Promise<void>>()
const pause = vi.fn<() => void>()
const tracks: AudioTrackStub[] = []

class AudioTrackStub {
  play = play
  pause = pause
  loop = false
  ended = false
  volume = 1
  src: string
  constructor(src: string) {
    this.src = src
    tracks.push(this)
  }
}

beforeEach(() => {
  vi.spyOn(window, 'addEventListener')
  play.mockReset().mockResolvedValue(undefined)
  pause.mockReset()
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  tracks.length = 0
  vi.stubGlobal('Audio', AudioTrackStub)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      blob: async () => new File([], url),
      json: async () => ({ messages: { own: {}, common: {} } }),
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

function render(search = '', fullscreen = false) {
  history.replaceState(null, '', '/' + search)
  const request = vi
    .fn<typeof document.documentElement.requestFullscreen>()
    .mockResolvedValue(undefined)
  const exit = vi.fn<typeof document.exitFullscreen>().mockResolvedValue(undefined)
  Object.defineProperties(document, {
    fullscreenEnabled: { configurable: true, value: fullscreen },
    fullscreenElement: { configurable: true, value: null },
    exitFullscreen: { configurable: true, value: exit },
  })
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    value: request,
  })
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
  const click = (name: string) => {
    const button = wrapper
      .findAll('button')
      .find((b) => (b.attributes('aria-label') ?? b.text()) === name)
    if (!button) throw new Error('Missing button: ' + name)
    return button.trigger('click')
  }
  return { wrapper, click, request, exit, destroy }
}

async function fullscreenChange(active: boolean) {
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    value: active ? document.documentElement : null,
  })
  document.dispatchEvent(new Event('fullscreenchange'))
  await flushPromises()
}

async function visibilityChange(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
}

async function key(key: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
  await flushPromises()
}

// jsdom marks all dispatched events as synthetic. Invoke the registered gesture handler directly.
async function touch() {
  const calls = vi.mocked(window.addEventListener).mock.calls
  const listener = calls.filter(([type]) => type === 'touchend').pop()?.[1]
  if (typeof listener !== 'function') throw new Error('Missing music gesture listener')
  listener({ type: 'touchend', isTrusted: true } as Event)
  await flushPromises()
}

async function loaded(mission = '0000') {
  await flushPromises()
  const pending: Promise<void>[] = []
  bus.emit('engine:prepare', (task) => pending.push(task))
  await Promise.all(pending)
  bus.emit('engine:map-loaded', { mission, tiles: 1, entities: 1 })
  await flushPromises()
}

afterEach(() => {
  vi.restoreAllMocks()
  history.replaceState(null, '', '/')
  bus.all.clear()
  vi.unstubAllGlobals()
  vi.mocked(createEngine).mockReset()
  for (const name of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen', 'hidden'])
    Reflect.deleteProperty(document, name)
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
})

describe('Game menus', () => {
  it('suppresses desktop right-click in menus and gameplay without changing touch or keyboard', async () => {
    let desktop = true
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: desktop && query === '(pointer: fine)',
    }))
    const { wrapper, click } = render()
    function blocked(selector: string, button = 2, pointerType = 'mouse') {
      const event = new PointerEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button,
        pointerType,
      })
      wrapper.get(selector).element.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(blocked('.menu')).toBe(true)
    expect(blocked('.menu', 0, '')).toBe(false)
    expect(blocked('.menu', 2, 'touch')).toBe(false)
    await click('Nueva partida')
    await loaded()
    expect(blocked('canvas')).toBe(true)
    desktop = false
    expect(blocked('canvas')).toBe(false)
  })

  it('tries fullscreen on touch devices and continues after denial without asking again', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }))
    const { click, request, wrapper } = render('', true)
    expect(createEngine).not.toHaveBeenCalled()
    expect(wrapper.get('h1').text()).toBe('Menú principal')
    expect(
      wrapper
        .get('.actions')
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Nueva partida', 'Jugar misión', 'Cargar partida', 'Opciones'])
    request.mockRejectedValueOnce(new Error('denied'))
    await click('Nueva partida')
    expect(request).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[role="status"]').text()).toContain('Cargando')
    await loaded()
    expect(wrapper.findAll('canvas')).toHaveLength(1)
    expect(wrapper.find('debug-panel-stub').exists()).toBe(false)
    expect(wrapper.find('.fullscreen-button').exists()).toBe(false)
    await click('Abrir menú de pausa')
    await click('Continuar')
    expect(request).toHaveBeenCalledOnce()
  })

  it('offers saving only in pause, disables loading and keeps options inside the current session', async () => {
    const { click, wrapper, request } = render('', true)
    for (const paused of [false, true]) {
      if (paused) {
        await click('Nueva partida')
        await loaded()
        await click('Abrir menú de pausa')
      }
      const menu = wrapper.get('.actions')
      expect(menu.findAll('button:disabled').map((b) => b.text())).toEqual(
        paused ? ['Guardar partida', 'Cargar partida'] : ['Cargar partida'],
      )
      expect(wrapper.get('.version').text()).toMatch(/^0\.\d{3}$/)
      await click('Opciones')
      expect(wrapper.get('h1').text()).toBe('Opciones')
      expect(wrapper.find('.fullscreen-button').exists()).toBe(false)
      expect(wrapper.findAll('[role="switch"]').map((b) => b.text())).toEqual([
        'Música ON',
        'Sonidos ON',
      ])
      expect(request).not.toHaveBeenCalled()
      await click('Volver')
      expect(wrapper.get('h1').text()).toBe(paused ? 'Pausa' : 'Menú principal')
      expect(useUiStore().isPaused).toBe(paused)
      expect(createEngine).toHaveBeenCalledTimes(paused ? 1 : 0)
    }
  })

  it('remembers manual fullscreen changes in both menus and respects browser exits in game', async () => {
    const { click, request, exit, wrapper } = render('', true)
    await click('Pantalla completa')
    await fullscreenChange(true)
    expect(localStorage.getItem('commandos.fullscreen')).toBe('on')
    await click('Salir de pantalla completa')
    expect(exit).toHaveBeenCalledOnce()
    await fullscreenChange(false)
    await click('Nueva partida')
    await loaded()
    expect(request).toHaveBeenCalledOnce()
    await click('Abrir menú de pausa')
    expect(wrapper.find('.fullscreen-button').exists()).toBe(true)
    await click('Pantalla completa')
    await fullscreenChange(true)
    await click('Continuar')
    expect(request).toHaveBeenCalledTimes(2)
    await fullscreenChange(false)
    expect(localStorage.getItem('commandos.fullscreen')).toBe('off')
    await click('Abrir menú de pausa')
    await click('Continuar')
    expect(request).toHaveBeenCalledTimes(2)
    expect(useUiStore().isPaused).toBe(false)
  })

  it('restores a saved fullscreen preference on continue but never on restart', async () => {
    localStorage.setItem('commandos.fullscreen', 'on')
    const { click, request } = render('?nivel=1', true)
    await loaded()
    await click('Abrir menú de pausa')
    await click('Reiniciar nivel')
    await click('Reiniciar')
    await loaded()
    expect(request).not.toHaveBeenCalled()
    await click('Abrir menú de pausa')
    request.mockRejectedValueOnce(new Error('denied'))
    await click('Continuar')
    expect(request).toHaveBeenCalledOnce()
    expect(useUiStore().isPaused).toBe(false)
  })

  it('waits for a real player gesture before creating or playing menu music', async () => {
    render()
    window.dispatchEvent(new Event('click'))
    window.dispatchEvent(new Event('touchend'))
    await key('ArrowDown')
    expect(tracks).toHaveLength(0)
    expect(play).not.toHaveBeenCalled()
    await touch()
    expect(play).toHaveBeenCalledOnce()
    expect(tracks[0]?.loop).toBe(true)
  })

  it('stops the title music while the page is hidden and resumes the same track', async () => {
    render()
    await touch()
    expect(play).toHaveBeenCalledOnce()
    await visibilityChange(true)
    expect(pause).toHaveBeenCalledOnce()
    await visibilityChange(false)
    expect(play).toHaveBeenCalledTimes(2)
    expect(tracks).toHaveLength(1)
  })

  it('keeps music and sounds independent across menus and resends sound settings on engine creation', async () => {
    const sounds = vi.fn<(on: boolean) => void>()
    bus.on('ui:sounds', sounds)
    const { click, wrapper } = render()
    await touch()
    expect(play).toHaveBeenCalledOnce()
    await click('Opciones')
    await click('Música')
    expect(pause).toHaveBeenCalledOnce()
    expect(wrapper.get('[aria-label="Música"]').attributes('aria-checked')).toBe('false')
    expect(sounds).not.toHaveBeenCalled()
    await click('Sonidos')
    expect(sounds).toHaveBeenLastCalledWith(false)
    expect(localStorage.getItem('commandos.music')).toBe('off')
    expect(localStorage.getItem('commandos.sounds')).toBe('off')
    await click('Volver')
    await click('Nueva partida')
    await loaded()
    expect(sounds).toHaveBeenCalledTimes(2)
    expect(sounds).toHaveBeenLastCalledWith(false)
    await click('Abrir menú de pausa')
    await click('Opciones')
    expect(play).toHaveBeenCalledOnce()
    expect(wrapper.findAll('[role="switch"]').map((b) => b.text())).toEqual([
      'Música OFF',
      'Sonidos OFF',
    ])
    await click('Música')
    expect(play).toHaveBeenCalledOnce()
    await click('Sonidos')
    expect(sounds).toHaveBeenLastCalledWith(true)
    await click('Volver')
    await click('Continuar')
    expect(pause).toHaveBeenCalledOnce()
    expect(play).toHaveBeenCalledTimes(2)
    expect(tracks[1]?.src).toContain('TENS01.wav')
  })

  it('waits for the complete intro before playing and releases its URL on restart', async () => {
    const { click, wrapper } = render('?nivel=1')
    await touch()
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    let finish!: (file: Blob) => void
    const download = new Promise<Blob>((resolve) => (finish = resolve))
    const answer = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      String(url).includes('TENS')
        ? ({ ok: true, blob: () => download } as Response)
        : answer(url, init),
    )
    const start = loaded()
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toContain('Cargando')
    expect(play).not.toHaveBeenCalled()
    finish(new File([], 'intro.wav'))
    await start
    expect(tracks[0]?.src).toBe('blob:intro.wav')
    await click('Abrir menú de pausa')
    await click('Reiniciar nivel')
    await click('Reiniciar')
    expect(revoke).toHaveBeenCalledWith('blob:intro.wav')
  })

  it('plays one cue after loading, resumes it in place and never replays a finished cue', async () => {
    const { click } = render('?nivel=1')
    expect(play).not.toHaveBeenCalled()
    await loaded()
    expect(play).not.toHaveBeenCalled()
    await touch()
    expect(tracks).toHaveLength(1)
    const cue = tracks[0]!
    expect(cue.src).toContain('TENS01.wav')
    expect(cue.loop).toBe(false)
    expect(cue.volume).toBe(0.75)
    await visibilityChange(true)
    expect(pause).toHaveBeenCalledOnce()
    await visibilityChange(false)
    expect(play).toHaveBeenCalledOnce()
    await click('Continuar')
    expect(play).toHaveBeenCalledTimes(2)
    expect(tracks).toHaveLength(1)
    cue.ended = true
    await key('p')
    await click('Continuar')
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('cycles the same five intros on level 2, once per successful start', async () => {
    const { click } = render('?nivel=2')
    await touch()
    expect(play).not.toHaveBeenCalled()
    for (const n of [1, 2, 3, 4, 5, 1]) {
      if (tracks.length) {
        await click('Abrir menú de pausa')
        await click('Reiniciar nivel')
        await click('Reiniciar')
      }
      await loaded('0001')
      expect(tracks[tracks.length - 1]?.src).toContain(`TENS0${n}.wav`)
    }
    expect(play).toHaveBeenCalledTimes(6)
  })

  it('retries a blocked mission cue on touch and cancels pending retries on pause', async () => {
    play.mockRejectedValue(new DOMException('Gesture required', 'NotAllowedError'))
    render('?nivel=2')
    await loaded('0001')
    await touch()
    expect(play).toHaveBeenCalledOnce()
    await touch()
    expect(play).toHaveBeenCalledTimes(2)
    await visibilityChange(true)
    await touch()
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('retries blocked menu music on the next gesture and stops it when starting the mission', async () => {
    play.mockRejectedValueOnce(new DOMException('Gesture required', 'NotAllowedError'))
    const { click } = render()
    await touch()
    expect(play).toHaveBeenCalledOnce()
    await touch()
    await click('Opciones')
    expect(play).toHaveBeenCalledTimes(2)
    pause.mockClear()
    await click('Volver')
    await click('Nueva partida')
    await loaded()
    expect(pause).toHaveBeenCalledOnce()
  })

  it('restores both disabled channels on page load', async () => {
    localStorage.setItem('commandos.music', 'off')
    localStorage.setItem('commandos.sounds', 'off')
    const { click, wrapper } = render()
    await touch()
    await click('Opciones')
    expect(play).not.toHaveBeenCalled()
    expect(
      wrapper.findAll('[role="switch"]').every((b) => b.attributes('aria-checked') === 'false'),
    ).toBe(true)
    await click('Música')
    expect(play).toHaveBeenCalledOnce()
  })

  it('pauses and resumes the same engine, including after cancelling a restart', async () => {
    const { click, wrapper, destroy, request } = render()
    const paused = vi.fn<() => void>()
    const resumed = vi.fn<() => void>()
    bus.on('ui:pause', paused)
    bus.on('ui:resume', resumed)
    await click('Nueva partida')
    await loaded()
    expect(request).not.toHaveBeenCalled()
    const canvas = wrapper.get('canvas').element
    await click('Abrir menú de pausa')
    expect(paused).toHaveBeenCalledOnce()
    expect(
      wrapper
        .get('.actions')
        .findAll('button')
        .map((button) => button.text()),
    ).toEqual([
      'Continuar',
      'Mapa y objetivos',
      'Guardar partida',
      'Cargar partida',
      'Opciones',
      'Reiniciar nivel',
      'Menú principal',
    ])
    expect(wrapper.get('h1').text()).toBe('Pausa')
    expect(wrapper.get('.backdrop').attributes('src')).toContain('background-wide.webp')
    await click('Reiniciar nivel')
    await click('Cancelar')
    expect(resumed).not.toHaveBeenCalled()
    await click('Continuar')
    expect(resumed).toHaveBeenCalledOnce()
    expect(wrapper.get('canvas').element).toBe(canvas)
    expect(destroy).not.toHaveBeenCalled()
  })

  it('restarts the selected level with just one new engine after confirmation', async () => {
    const { click, wrapper, destroy } = render('?nivel=2&debug=1')
    await loaded()
    expect(wrapper.find('debug-panel-stub').exists()).toBe(true)
    const canvas = wrapper.get('canvas').element
    await click('Abrir menú de pausa')
    await click('Reiniciar nivel')
    expect(destroy).not.toHaveBeenCalled()
    await click('Reiniciar')
    await loaded()
    expect(location.search).toBe('?nivel=2&debug=1')
    expect(useUiStore().isPaused).toBe(false)
    expect(createEngine).toHaveBeenCalledTimes(2)
    expect(destroy).toHaveBeenCalledOnce()
    expect(wrapper.findAll('canvas')).toHaveLength(1)
    expect(wrapper.get('canvas').element).not.toBe(canvas)
  })

  it('pauses a visible mission on window blur and waits for Continuar after focus returns', async () => {
    const { click, wrapper } = render()
    const cameraMenu = vi.fn<(open: boolean) => void>()
    bus.on('ui:pause-menu', cameraMenu)
    window.dispatchEvent(new FocusEvent('blur'))
    expect(useUiStore().isPaused).toBe(false)
    window.dispatchEvent(new FocusEvent('focus'))
    await click('Nueva partida')
    await loaded()
    await touch()
    const canvas = wrapper.get('canvas').element
    const burger = wrapper.get<HTMLButtonElement>('.burger').element
    burger.focus()
    burger.blur()
    expect(useUiStore().isPaused).toBe(false)

    expect(document.hidden).toBe(false)
    window.dispatchEvent(new FocusEvent('blur'))
    expect(useUiStore().isPaused).toBe(true)
    await flushPromises()
    expect(pause).toHaveBeenCalledOnce()
    window.dispatchEvent(new FocusEvent('focus'))
    await key('Escape')
    expect(wrapper.get('h1').text()).toBe('Pausa')
    expect(document.activeElement?.textContent).toBe('Continuar')
    expect(useUiStore().isPaused).toBe(true)
    expect(cameraMenu.mock.calls).toEqual([[true]])
    expect(play).toHaveBeenCalledOnce()

    await click('Continuar')
    expect(cameraMenu.mock.calls).toEqual([[true], [false]])
    expect(useUiStore().isPaused).toBe(false)
    expect(play).toHaveBeenCalledTimes(2)
    expect(wrapper.get('canvas').element).toBe(canvas)
  })

  it('pauses even during loading and waits for the player on return', async () => {
    const { click, wrapper, request } = render('', true)
    await visibilityChange(true)
    expect(useUiStore().isPaused).toBe(false)
    await visibilityChange(false)
    await click('Nueva partida')
    await visibilityChange(true)
    expect(useUiStore().isPaused).toBe(true)
    expect(wrapper.get('[role="status"]').text()).toContain('Cargando')
    await loaded()
    window.dispatchEvent(new Event('pagehide'))
    await visibilityChange(false)
    expect(wrapper.get('h1').text()).toBe('Pausa')
    await key('Escape')
    expect(useUiStore().isPaused).toBe(true)
    expect(play).not.toHaveBeenCalled()
    await click('Continuar')
    expect(useUiStore().isPaused).toBe(false)
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps the fullscreen choice when the browser drops it in the background', async () => {
    const { click, request } = render('?nivel=1', true)
    await loaded()
    await fullscreenChange(true)
    await visibilityChange(true)
    await fullscreenChange(false)
    await visibilityChange(false)
    expect(useUiStore().isPaused).toBe(true)
    expect(request).not.toHaveBeenCalled()
    await click('Continuar')
    expect(request).toHaveBeenCalledOnce()
  })

  it('navigates enabled buttons, restores focus and preserves a submenu across interruptions', async () => {
    const { click } = render()
    await click('Opciones')
    expect(document.activeElement?.textContent).toBe('Música ON')
    await key('Escape')
    expect(document.activeElement?.textContent).toBe('Opciones')
    await key('ArrowUp')
    expect(document.activeElement?.textContent).toBe('Jugar misión')
    await key('ArrowUp')
    expect(document.activeElement?.textContent).toBe('Nueva partida')
    await click('Nueva partida')
    await loaded()
    await key('p')
    expect(document.activeElement?.textContent).toBe('Continuar')
    await key('ArrowDown')
    expect(document.activeElement?.textContent).toBe('Mapa y objetivos')
    await key('ArrowDown')
    expect(document.activeElement?.textContent).toBe('Opciones')
    await click('Reiniciar nivel')
    expect(document.activeElement?.textContent).toBe('Cancelar')
    window.dispatchEvent(new FocusEvent('blur'))
    await visibilityChange(true)
    await visibilityChange(false)
    window.dispatchEvent(new FocusEvent('focus'))
    await key('Escape')
    expect(document.activeElement?.textContent).toBe('Reiniciar nivel')
    await click('Continuar')
    expect(useUiStore().isPaused).toBe(false)
    await key('Escape')
    expect(useUiStore().isPaused).toBe(true)
    await key('Escape')
    expect(useUiStore().isPaused).toBe(false)
  })

  it('leaves only after confirmation and clears the level override for the next new game', async () => {
    const { click, wrapper, destroy } = render('?nivel=2&debug=1')
    await loaded()
    await touch()
    await click('Abrir menú de pausa')
    await click('Menú principal')
    expect(wrapper.text()).toContain('Se perderá el progreso')
    expect(document.activeElement?.textContent).toBe('Cancelar')
    await click('Cancelar')
    expect(document.activeElement?.textContent).toBe('Menú principal')
    expect(destroy).not.toHaveBeenCalled()
    await click('Menú principal')
    await click('Salir al menú')
    await flushPromises()
    expect(destroy).toHaveBeenCalledOnce()
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(location.search).toBe('?debug=1')
    expect(play).toHaveBeenCalledTimes(2)
    expect(tracks[1]?.src).toContain('menu.wav')
    expect(tracks[1]?.loop).toBe(true)
    expect(wrapper.get('h1').text()).toBe('Menú principal')
    await click('Nueva partida')
    await loaded()
    expect(createEngine).toHaveBeenCalledTimes(2)
    expect(tracks[2]?.src).toContain('TENS02.wav')
    expect(useUiStore().isPaused).toBe(false)
  })

  it('preserves a previous debug pause', async () => {
    const { click } = render('?nivel=1&debug=1')
    await loaded()
    useUiStore().pause()
    await click('Abrir menú de pausa')
    await click('Continuar')
    expect(useUiStore().isPaused).toBe(true)
  })

  it('offers a retry when the engine cannot start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { click, wrapper } = render()
    vi.mocked(createEngine).mockRejectedValueOnce(new Error('No WebGL'))
    await click('Nueva partida')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await click('Reintentar')
    await loaded()
    expect(wrapper.find('.menu').exists()).toBe(false)
    expect(createEngine).toHaveBeenCalledTimes(2)
  })

  it('can retry a failed load', async () => {
    const { click, wrapper } = render('?nivel=1')
    await flushPromises()
    bus.emit('engine:map-error', { message: 'Failed' })
    await flushPromises()
    await click('Reintentar')
    await loaded()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(createEngine).toHaveBeenCalledTimes(2)
  })
})
