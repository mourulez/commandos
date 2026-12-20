import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import App from '@/App.vue'
import { bus } from '@/bridge/bus'
import { createEngine } from '@/engine'
import { useUiStore } from '@/stores/ui'

vi.mock('@/engine', () => ({ createEngine: vi.fn<typeof createEngine>() }))
enableAutoUnmount(afterEach)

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

async function loaded() {
  await flushPromises()
  bus.emit('engine:map-loaded', { mission: '0000', tiles: 1, entities: 1 })
  await flushPromises()
}

afterEach(() => {
  history.replaceState(null, '', '/')
  bus.all.clear()
  vi.mocked(createEngine).mockReset()
  for (const name of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen'])
    Reflect.deleteProperty(document, name)
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
})

describe('Game menus', () => {
  it('waits for the player, then starts even when fullscreen is denied', async () => {
    const { click, request, wrapper } = render('', true)
    expect(createEngine).not.toHaveBeenCalled()
    expect(wrapper.get('h1').text()).toBe('Menú principal')
    expect(
      wrapper
        .get('.actions')
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Nueva partida', 'Guardar partida', 'Cargar partida', 'Opciones'])
    request.mockRejectedValueOnce(new Error('denied'))
    await click('Nueva partida')
    expect(request).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[role="status"]').text()).toContain('Cargando')
    await loaded()
    expect(wrapper.findAll('canvas')).toHaveLength(1)
    expect(wrapper.find('debug-panel-stub').exists()).toBe(false)
    expect(wrapper.find('.fullscreen-button').exists()).toBe(false)
  })

  it('disables save and load in both menus and keeps options inside the current session', async () => {
    const { click, wrapper, request } = render('', true)
    for (const paused of [false, true]) {
      if (paused) {
        await click('Nueva partida')
        await loaded()
        await click('Abrir menú de pausa')
      }
      const menu = wrapper.get('.actions')
      expect(menu.findAll('button:disabled').map((b) => b.text())).toEqual([
        'Guardar partida',
        'Cargar partida',
      ])
      expect(wrapper.get('.version').text()).toMatch(/^0\.\d{3}$/)
      await click('Opciones')
      expect(wrapper.get('h1').text()).toBe('Opciones')
      await click('Pantalla completa')
      expect(request).toHaveBeenCalled()
      await click('Volver')
      expect(wrapper.get('h1').text()).toBe(paused ? 'Pausa' : 'Menú principal')
      expect(useUiStore().isPaused).toBe(paused)
      expect(createEngine).toHaveBeenCalledTimes(paused ? 1 : 0)
    }
  })

  it('allows fullscreen on the title and exit from pause without requesting it twice', async () => {
    const { click, request, exit } = render('', true)
    await click('Pantalla completa')
    Object.defineProperty(document, 'fullscreenElement', { value: document.documentElement })
    document.dispatchEvent(new Event('fullscreenchange'))
    await click('Nueva partida')
    await loaded()
    expect(request).toHaveBeenCalledTimes(1)
    await click('Abrir menú de pausa')
    await click('Salir de pantalla completa')
    expect(exit).toHaveBeenCalledTimes(1)
    expect(useUiStore().isPaused).toBe(true)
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
    ).toEqual(['Continuar', 'Guardar partida', 'Cargar partida', 'Opciones', 'Reiniciar nivel'])
    expect(wrapper.get('h1').text()).toBe('Pausa')
    expect(wrapper.get('.backdrop').attributes('src')).toContain('background-wide.png')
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

  it('preserves a previous debug pause', async () => {
    const { click } = render('?nivel=1&debug=1')
    await loaded()
    useUiStore().pause()
    await click('Abrir menú de pausa')
    await click('Continuar')
    expect(useUiStore().isPaused).toBe(true)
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
