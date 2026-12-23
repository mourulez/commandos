// What the interface is told of the mission (docs/motor/mision.md §9): its objectives, and its ends
// and warnings. Copies: the simulation goes on with its own.

import type { MissionReport, ObjectiveStatus } from '@/bridge/bus'
import type { MissionGoals } from '@/formats/mission'
import type { MissionNotice, MissionState } from '@/sim/mission'
import { damageStars, merits, timeStars } from '@/sim/score'

/**
 * The objectives, in the order of the MIS, with its names; none if the map is played without a
 * mission. One is met as soon as it starts to burn, or dies: what the evaluation asks for (§3.2).
 */
export function objectiveStatus(
  mission: MissionState | null,
  goals: MissionGoals | undefined,
): ObjectiveStatus[] {
  return (mission?.objectives ?? []).map(({ id, marked }, i) => ({
    name: goals?.objectives[i]?.name ?? id,
    met: marked,
  }))
}

/** A notice, with the stars its score gives. */
export function missionReport({ code, result, score }: MissionNotice): MissionReport {
  return {
    code,
    result,
    score: { ...score, destroyed: { ...score.destroyed }, total: { ...score.total } },
    stars: { time: timeStars(score), damage: damageStars(score), merits: merits(score) },
  }
}
