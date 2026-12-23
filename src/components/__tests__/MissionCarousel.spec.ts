import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import App from '@/App.vue'
import { bus, type MissionReport } from '@/bridge/bus'
import { createEngine } from '@/engine'
import { LEVELS } from '@/engine/map/missionAssets'
import { PLAYABLE_MISSIONS } from '../missionList'
import { ACCEPT_DELAY_MS } from '../missionScreen'

vi.mock('@/engine', () => ({ createEngine: vi.fn<typeof createEngine>() }))
enableAutoUnmount(afterEach)

const storage = new Map<string, string>()

beforeEach(() => {
  storage.clear()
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
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      blob: async () => new File([], url),
      json: async () => ({
        title: `Título ${/missions\/(\d+)/.exec(url)?.[1]}`,
        date: 'fecha',
        place: 'lugar',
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
})

afterEach(() => {
  vi.useRealTimers()
  history.replaceState(null, '', '/')
  bus.all.clear()
  vi.unstubAllGlobals()
  vi.mocked(createEngine).mockReset()
})

function render(search = '') {
  history.replaceState(history.state, '', '/' + search)
  const wrapper = mount(App, {
    attachTo: document.body,
    global: {
      plugins: [createPinia()],
      stubs: { SquadPortraits: true, VerbStack: true, DebugPanel: true },
    },
  })
  const click = async (selector: string | RegExp) => {
    const found =
      typeof selector === 'string'
        ? wrapper.find(selector)
        : wrapper.findAll('button').find((b) => selector.test(b.text()))
    if (!found?.exists()) throw new Error('Missing: ' + selector)
    await found.trigger('click')
    await flushPromises()
  }
  const options = () => wrapper.findAll('[data-actions] button').map((b) => b.text())
  return { wrapper, click, options }
}

async function load(mission: string) {
  await flushPromises()
  const pending: Promise<void>[] = []
  bus.emit('engine:prepare', (task) => pending.push(task))
  await Promise.all(pending)
  bus.emit('engine:map-loaded', { mission, tiles: 1, entities: 1 })
  await flushPromises()
}

async function end(code: MissionReport['code'], merits = 0) {
  const count = { soldiers: 0, vehicles: 0, buildings: 0 }
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  bus.emit('engine:mission', {
    code,
    result: code === 1 ? 'won' : 'lost',
    score: { ticks: 1, parTicks: 1, lost: 0, commandos: 3, destroyed: count, total: count },
    stars: { time: 0, damage: 0, merits },
  })
  await flushPromises()
  vi.advanceTimersByTime(ACCEPT_DELAY_MS)
  await flushPromises()
}

const level = () => new URLSearchParams(location.search).get('nivel')
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.mission

describe('Jugar misión', () => {
  it('offers the levels the engine can load, in the campaign order', () => {
    expect(PLAYABLE_MISSIONS.map((m) => [String(m.number), m.id])).toEqual([...LEVELS])
  })

  it('follows «Nueva partida» and shows each mission with its name', async () => {
    const { wrapper, click, options } = render()
    expect(options().slice(0, 2)).toEqual(['Nueva partida', 'Jugar misión'])
    expect(wrapper.find('img[src*="briefing"]').exists()).toBe(false)
    await click(/^Jugar misión$/)
    const cards = wrapper.findAll('[data-mission]')
    expect(cards.map((c) => c.attributes('data-mission'))).toEqual(['1', '2'])
    expect(cards[1]!.text()).toContain('Título 0001')
    expect(cards[1]!.text()).toContain('Misión 2 · fecha')
    expect(cards[1]!.text()).toContain('lugar')
    expect(cards[1]!.get('img').attributes('src')).toContain('briefing')
    expect(focused()).toBe('1')
  })

  it('lights the mission in the middle of the row, not the one with the focus', async () => {
    const { wrapper, click } = render()
    await click(/^Jugar misión$/)
    const cards = wrapper.findAll('[data-mission]')
    const lit = () => cards.map((c) => c.classes('middle'))
    expect(lit()).toEqual([true, false])
    cards[1]!.element.dispatchEvent(new FocusEvent('focus'))
    await flushPromises()
    expect(lit()).toEqual([true, false])
    // jsdom has no layout: the row's centre at 400, the second card over it.
    const place = (e: Element, x: number) =>
      vi.spyOn(e, 'getBoundingClientRect').mockReturnValue(new DOMRect(x, 0, 200, 100))
    place(wrapper.get('.track').element, 300)
    place(cards[0]!.element, 0)
    place(cards[1]!.element, 310)
    await wrapper.get('.track').trigger('scroll')
    expect(lit()).toEqual([false, true])
    expect(cards[1]!.attributes('data-primary')).toBeDefined()
  })

  /** The row with a layout jsdom does not have: each card in the middle on demand. */
  async function row() {
    const rendered = render()
    await rendered.click(/^Jugar misión$/)
    const track = rendered.wrapper.get('.track').element as HTMLElement
    const cards = rendered.wrapper.findAll('[data-mission]').map((c) => c.element as HTMLElement)
    const place = (e: Element, x: () => number) =>
      vi.spyOn(e, 'getBoundingClientRect').mockImplementation(() => new DOMRect(x(), 0, 200, 100))
    let shown = 0
    place(track, () => 0)
    cards.forEach((card, i) => place(card, () => (i - shown) * 300))
    const scrollTo = async (index: number) => {
      shown = index
      track.dispatchEvent(new Event('scroll'))
      await flushPromises()
    }
    return { ...rendered, track, cards, scrollTo }
  }

  it('moves the focus of a mission with the row, without scrolling it again', async () => {
    const { wrapper, cards, scrollTo } = await row()
    const focus = vi.spyOn(cards[1]!, 'focus')
    // As after a keyboard focus, where a new focus is visible too.
    vi.spyOn(cards[1]!, 'matches').mockReturnValue(true)
    cards[1]!.scrollIntoView = vi.fn<() => void>()
    await scrollTo(1)
    expect(focused()).toBe('2')
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(cards[1]!.scrollIntoView).not.toHaveBeenCalled()

    const back = wrapper.get('.back').element as HTMLElement
    back.focus()
    await scrollTo(0)
    expect(document.activeElement).toBe(back)
  })

  it('keeps the focus on the mission the keyboard is moving to', async () => {
    const { wrapper, track, cards, scrollTo } = await row()
    vi.spyOn(cards[1]!, 'matches').mockReturnValue(true)
    cards[1]!.scrollIntoView = vi.fn<() => void>()
    cards[1]!.focus()
    await flushPromises()
    expect(cards[1]!.scrollIntoView).toHaveBeenCalledOnce()
    // The first steps of the way there, with the other mission still nearer.
    await scrollTo(0)
    expect(focused()).toBe('2')
    expect(wrapper.get('[data-mission="2"]').classes()).toContain('middle')
    // A finger takes over.
    track.dispatchEvent(new Event('pointerdown'))
    await scrollTo(0)
    expect(focused()).toBe('1')
  })

  /** A keyboard move to the second mission, with the row still on the first. */
  async function moving() {
    const rendered = await row()
    const second = rendered.cards[1]!
    vi.spyOn(second, 'matches').mockReturnValue(true)
    second.scrollIntoView = vi.fn<() => void>()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    second.focus()
    await flushPromises()
    const lit = () => rendered.cards.map((c) => c.classList.contains('middle'))
    const wait = async () => {
      vi.advanceTimersByTime(1000)
      await flushPromises()
    }
    return { ...rendered, lit, wait }
  }

  it('gives up a move the row never finishes: light and focus stay together', async () => {
    const { lit, wait, scrollTo } = await moving()
    await scrollTo(0)
    expect(lit()).toEqual([false, true])
    await wait()
    expect(lit()).toEqual([true, false])
    expect(focused()).toBe('1')
  })

  it('looks again at the middle after a resize, though nothing scrolled', async () => {
    const { lit, wait } = await moving()
    await wait()
    window.dispatchEvent(new Event('resize'))
    await wait()
    expect(lit()).toEqual([true, false])
    expect(focused()).toBe('1')
  })

  it('keeps the move when the focus leaves the lit mission and comes back', async () => {
    const { wrapper, cards, lit, scrollTo } = await moving()
    ;(wrapper.get('.back').element as HTMLElement).focus()
    cards[1]!.focus()
    await scrollTo(0)
    expect(lit()).toEqual([false, true])
    expect(focused()).toBe('2')
  })

  it('takes a scroll that arrives once the list is gone', async () => {
    const { track, click } = await row()
    const errors = vi.fn<(event: ErrorEvent) => void>((event) => event.preventDefault())
    window.addEventListener('error', errors)
    await click('[data-mission="1"]')
    track.dispatchEvent(new Event('scroll'))
    await flushPromises()
    window.removeEventListener('error', errors)
    expect(errors).not.toHaveBeenCalled()
  })

  it('does not show the browser mark for a picture that fails', async () => {
    const { wrapper, click } = render()
    await click(/^Jugar misión$/)
    const picture = wrapper.get('[data-mission="2"] img[src*="briefing"]')
    await picture.trigger('error')
    expect(picture.classes()).toContain('broken')
    expect(wrapper.get('[data-mission="2"]').text()).toContain('Misión 2')
    await click('[data-mission="2"]')
    expect(level()).toBe('2')
  })

  it('moves with the arrows and goes back with Esc, on its option', async () => {
    const { wrapper, click } = render()
    await click(/^Jugar misión$/)
    const press = async (key: string) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
      await flushPromises()
    }
    await press('ArrowRight')
    expect(focused()).toBe('2')
    await press('Escape')
    expect(wrapper.find('[data-mission]').exists()).toBe(false)
    expect(document.activeElement?.textContent).toBe('Jugar misión')
  })

  it('plays the chosen mission and leaves the campaign alone', async () => {
    const { wrapper, click, options } = render()
    await click(/^Jugar misión$/)
    await click('[data-mission="1"]')
    expect(level()).toBe('1')
    expect(createEngine).toHaveBeenCalledOnce()
    await load('0000')
    await end(1, 3)
    expect(options()).toEqual(['Reiniciar nivel', 'Menú principal'])
    expect(storage.has('commandos.campaign')).toBe(false)
    await click(/^Menú principal$/)
    expect(level()).toBeNull()
    expect(wrapper.find('[data-mission]').exists()).toBe(true)
    expect(focused()).toBe('1')

    vi.useRealTimers()
    await click('[data-mission="2"]')
    expect(level()).toBe('2')
    await load('0001')
    await end(2)
    await click(/^Menú principal$/)
    expect(focused()).toBe('2')
  })

  it('goes to the title from the pause menu', async () => {
    const { wrapper, click, options } = render()
    await click(/^Jugar misión$/)
    await click('[data-mission="2"]')
    await load('0001')
    await click('.burger')
    await click(/^Menú principal$/)
    await click(/^Salir al menú$/)
    expect(options()[0]).toBe('Nueva partida')
    expect(wrapper.find('[data-mission]').exists()).toBe(false)
    expect(level()).toBeNull()
  })

  it('is still a mission on its own after reloading the page, unlike a level URL', async () => {
    history.replaceState({ loose: true }, '', '/')
    const again = render('?nivel=1')
    await load('0000')
    await end(1, 3)
    expect(storage.has('commandos.campaign')).toBe(false)
    again.wrapper.unmount()
    vi.useRealTimers()

    history.replaceState(null, '', '/')
    const { options } = render('?nivel=1')
    await load('0000')
    await end(1, 3)
    expect(options()[0]).toBe('Siguiente misión')
    expect(storage.has('commandos.campaign')).toBe(true)
  })
})
