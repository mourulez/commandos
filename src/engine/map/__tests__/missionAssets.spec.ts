import { describe, expect, it } from 'vitest'

import { LEVELS, missionAssets, missionFromQuery } from '../missionAssets'

describe('missionFromQuery', () => {
  it('loads the level the URL asks for', () => {
    expect(missionFromQuery('?nivel=1')).toBe('0000')
    expect(missionFromQuery('?nivel=2')).toBe('0001')
    expect(missionFromQuery('?debug=1&nivel=2')).toBe('0001')
  })

  it('loads level 1 without the parameter', () => {
    expect(missionFromQuery('')).toBe('0000')
    expect(missionFromQuery('?')).toBe('0000')
    expect(missionFromQuery('?level=2')).toBe('0000')
  })

  it('loads level 1 when the parameter is wrong', () => {
    const bad = ['', '0', '3', '02', '2 ', ' 2', '2.0', 'dos', '0001', 'constructor']
    expect(bad.map((v) => missionFromQuery(`?nivel=${encodeURIComponent(v)}`))).toEqual(
      bad.map(() => '0000'),
    )
    expect(missionFromQuery('?nivel')).toBe('0000')
  })
})

describe('missionAssets', () => {
  it('has every file of every level', () => {
    for (const id of LEVELS.values()) {
      const urls = missionAssets(id)
      expect(urls.id).toBe(id)
      const elsewhere = Object.entries(urls).filter(
        ([key, url]) => key !== 'id' && !url.includes(`missions/${id}/`),
      )
      expect(elsewhere).toEqual([])
    }
  })

  it('keeps each mission to its own files', () => {
    expect(missionAssets('0000').sec).not.toBe(missionAssets('0001').sec)
    expect(missionAssets('0001').elemAtlasPng).toMatch(/missions\/0001\/elem-atlas\.png/)
  })

  it('throws for a mission that has not been converted', () => {
    expect(() => missionAssets('0099')).toThrow(/0099/)
  })
})
