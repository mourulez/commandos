import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { LEVELS } from '@/engine/map/missionAssets'
import { damageStars, merits, rankOf, rankProgress, timeStars } from '@/sim/score'
import score from '@assets/ui/score.json'
import { TEXT_MISSIONS } from '../missionTexts'

describe('the data of the score screen', () => {
  it('gives the stars of the examples of mision.md §8.3', () => {
    const first = { ticks: 3000, parTicks: 3100, lost: 100, commandos: 3 }
    const second = { ticks: 12000, parTicks: 6980, lost: 300, commandos: 5 }
    const none = { soldiers: 0, vehicles: 0, buildings: 0 }
    const stars = (s: typeof first) => {
      const full = { ...s, destroyed: none, total: none }
      return [timeStars(full), damageStars(full), merits(full)]
    }
    expect(stars(first)).toEqual([3, 3, 3])
    expect(stars(second)).toEqual([2, 2, 2])
    expect([rankOf(5), rankProgress(5), rankOf(6)]).toEqual([0, 5, 1])
  })

  it('has its drawings, and every imported mission is a level of the campaign', () => {
    const { icons, stars, promotion, uniforms, campaign } = score
    for (const image of [
      ...Object.values(icons),
      stars.mission,
      stars.merit,
      promotion,
      ...uniforms,
    ])
      expect(readFileSync('assets/ui/' + image.file).length).toBeGreaterThan(0)
    expect(uniforms).toHaveLength(11)
    for (const [number, mission] of LEVELS)
      expect(campaign[number as keyof typeof campaign]).toBe(mission)
    expect(new Set(TEXT_MISSIONS)).toEqual(new Set(LEVELS.values()))
  })
})
