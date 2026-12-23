import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useCampaignStore } from '../campaign'

function stored(value: string | null) {
  const storage = new Map<string, string>()
  if (value !== null) storage.set('commandos.campaign', value)
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, v: string) => storage.set(key, v),
  })
  setActivePinia(createPinia())
  return { store: useCampaignStore(), storage }
}

afterEach(() => vi.unstubAllGlobals())

describe('the merits of the campaign', () => {
  it('adds each mission to the one before, once however many times it is played', () => {
    const { store, storage } = stored(null)
    expect(store.win(1, 3)).toEqual({ before: 0, total: 3 })
    expect(store.win(2, 2)).toEqual({ before: 3, total: 5 })
    expect(store.win(2, 3)).toEqual({ before: 3, total: 6 })
    expect(store.win(1, 1)).toEqual({ before: 0, total: 1 })
    expect(JSON.parse(storage.get('commandos.campaign')!)).toEqual({
      version: 1,
      after: { 1: 1, 2: 6 },
    })
    setActivePinia(createPinia())
    expect(useCampaignStore().after).toEqual({ 1: 1, 2: 6 })
  })

  it.each(['nonsense', 'null', '7', '{"version":2,"after":{"1":3}}', '{"version":1}'])(
    'starts again over a saved value of %s',
    (value) => {
      expect(stored(value).store.win(2, 2)).toEqual({ before: 0, total: 2 })
    },
  )

  it('keeps counting when the browser blocks storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    setActivePinia(createPinia())
    const store = useCampaignStore()
    store.win(1, 3)
    expect(store.win(2, 3)).toEqual({ before: 3, total: 6 })
  })
})
