// docs/motor/mision.md §6.2 and §8.3.

import { describe, expect, it } from 'vitest'

import { damageStars, merits, rankOf, rankProgress, timeStars, type MissionScore } from '../score'

const none = { soldiers: 0, vehicles: 0, buildings: 0 }
const score = (ticks: number, parTicks: number, lost: number, commandos: number): MissionScore => ({
  ...{ ticks, parTicks, lost, commandos },
  ...{ destroyed: none, total: none },
})

describe('the score of a mission', () => {
  it('mission 1 won in 3000 ticks with 100 of energy lost: 3, 3 and 3', () => {
    const one = score(3000, 3100, 100, 3)
    expect([timeStars(one), damageStars(one), merits(one)]).toEqual([3, 3, 3])
  })

  it('mission 2 in 12000 ticks with 300 lost: 2, 2 and 2', () => {
    const two = score(12000, 6980, 300, 5)
    expect([timeStars(two), damageStars(two), merits(two)]).toEqual([2, 2, 2])
  })

  it('both, one after the other: 5 merits, rank 0 and 5 on the way; one more, rank 1', () => {
    const total = merits(score(3000, 3100, 100, 3)) + merits(score(12000, 6980, 300, 5))
    expect([total, rankOf(total), rankProgress(total)]).toEqual([5, 0, 5])
    expect([rankOf(total + 1), rankProgress(total + 1)]).toEqual([1, 0])
    // Three merits in each of the twenty missions: the last rank, for good.
    expect([rankOf(60), rankProgress(60), rankOf(90), rankProgress(90)]).toEqual([10, 0, 10, 5])
  })

  it('changes at the limits of the table', () => {
    const time = (parTicks: number, ticks: number[]) =>
      ticks.map((t) => timeStars({ ticks: t, parTicks }))
    expect(time(3100, [0, 4649, 4650, 7749, 7750, 10849, 10850, 1e6])).toEqual([
      3, 3, 2, 2, 1, 1, 0, 0,
    ])
    expect(time(6980, [10469, 10470, 17449, 17450, 24429, 24430])).toEqual([3, 2, 2, 1, 1, 0])
    const damage = (commandos: number, lost: number[]) =>
      lost.map((n) => damageStars({ lost: n, commandos }))
    expect(damage(3, [0, 149, 150, 299, 300, 449, 450, 5000])).toEqual([3, 3, 2, 2, 1, 1, 0, 0])
    expect(damage(5, [249, 250, 499, 500, 749, 750])).toEqual([3, 2, 2, 1, 1, 0])
  })

  it('takes the floor of half the stars', () => {
    expect(merits(score(0, 3100, 450, 3))).toBe(1)
    expect(merits(score(1e6, 3100, 150, 3))).toBe(1)
  })
})
