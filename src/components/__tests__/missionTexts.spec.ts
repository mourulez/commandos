import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { MissionTexts } from '@/formats/str'
import { loadMissionTexts, missionMessage, TEXT_MISSIONS } from '../missionTexts'

const file = (id: string) =>
  JSON.parse(readFileSync(`assets/missions/${id}/texts.json`, 'utf8')) as MissionTexts

afterEach(() => vi.unstubAllGlobals())

describe('the texts for the interface', () => {
  it('loads the texts of a mission, and fails when they cannot be had', async () => {
    const fetch = vi.fn<(url: string) => Promise<unknown>>(async (url) => ({
      ok: !url.includes('0001'),
      status: 404,
      json: async () => file('0000'),
    }))
    vi.stubGlobal('fetch', fetch)
    expect((await loadMissionTexts('0000')).title).toBe(file('0000').title)
    expect(fetch.mock.calls[0]![0]).toContain('0000/texts.json')
    await expect(loadMissionTexts('0001')).rejects.toThrow(/404/)
    await expect(loadMissionTexts('9999')).rejects.toThrow(/9999/)
  })

  it('looks a code up in the messages of the mission before the common ones', () => {
    const texts = {
      messages: { own: { IOK2: 'propio' }, common: { IOK2: 'común', GOVE: 'fin' } },
    } as unknown as MissionTexts
    expect(missionMessage(texts, 'IOK2')).toBe('propio')
    expect(missionMessage(texts, 'GOVE')).toBe('fin')
    expect(missionMessage(texts, 'AMUC')).toBe('CADENA DESCONOCIDA')
    expect(missionMessage(undefined, 'GOVE')).toBe('CADENA DESCONOCIDA')
  })

  it.each(TEXT_MISSIONS)('has every message of the end screens in mission %s', (id) => {
    for (const code of ['GOVE', 'IOK2', 'ALOL', 'NOOB', 'ALMU', 'NOES', 'NOVE', 'IAMU'])
      expect([code, missionMessage(file(id), code)]).not.toContain('CADENA DESCONOCIDA')
  })
})
