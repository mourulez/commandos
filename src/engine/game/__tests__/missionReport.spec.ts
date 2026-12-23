import { describe, expect, it } from 'vitest'

import type { MissionGoals } from '@/formats/mission'
import type { MissionNotice, MissionState } from '@/sim/mission'
import { missionReport, objectiveStatus } from '../missionReport'

describe('the objectives for the interface', () => {
  const mark = (id: string, marked: boolean, done: boolean) => ({ id, sound: null, marked, done })
  const mission = {
    objectives: [mark('PATR_0001#2', false, false), mark('RADIOEXP', true, false)],
  } as Partial<MissionState> as MissionState
  const goals = {
    objectives: [{ name: 'PATR_0001' }, { name: 'RADIOEXP' }],
  } as Partial<MissionGoals> as MissionGoals

  it('go by their name in the MIS, and are met as they start to burn', () => {
    expect(objectiveStatus(mission, goals)).toEqual([
      { name: 'PATR_0001', met: false },
      { name: 'RADIOEXP', met: true },
    ])
  })

  it('are none in a map played without a mission', () => {
    expect(objectiveStatus(null, goals)).toEqual([])
  })
})

it('a notice goes with its score and the stars it gives, in objects of its own', () => {
  const notice: MissionNotice = {
    code: 1,
    result: 'won',
    score: {
      ticks: 12000,
      parTicks: 6980,
      lost: 300,
      commandos: 5,
      destroyed: { soldiers: 4, vehicles: 0, buildings: 1 },
      total: { soldiers: 20, vehicles: 1, buildings: 9 },
    },
  }
  const report = missionReport(notice)
  // docs/motor/mision.md §8.3.
  expect(report).toEqual({ ...notice, stars: { time: 2, damage: 2, merits: 2 } })
  expect(report.score.destroyed).not.toBe(notice.score.destroyed)
})
