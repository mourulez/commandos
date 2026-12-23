// What the interface is told of the mission (docs/motor/mision.md §9): its objectives, and its ends
// and warnings. Copies: the simulation goes on with its own.

import type { MapPositions, MissionReport, ObjectiveStatus } from '@/bridge/bus'
import type { MissionGoals } from '@/formats/mission'
import type { World } from '@/sim/world'
import { worldToScreen } from '../map/projection'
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

/** What the minimap marks of the world as it is now, in map pixels. */
export function mapPositions(
  sim: World,
  commandos: readonly string[],
  goals: MissionGoals | undefined,
  width: number,
  height: number,
): MapPositions {
  const at = ({ x, y, z }: { x: number; y: number; z: number }) => worldToScreen(x, y, z)
  /** The unit, or what carries it: one aboard is where its craft is. */
  const body = (id: string) => {
    const unit = sim.unit(id)
    const craft = unit?.aboard?.craft
    return (craft === undefined ? undefined : (sim.object(craft) ?? sim.unit(craft))) ?? unit
  }
  const exit = goals?.exit
  return {
    width,
    height,
    commandos: commandos.flatMap((token) => {
      const unit = sim.unit(token)
      return !unit || unit.death ? [] : [{ token, at: at(body(token)!) }]
    }),
    objectives: (sim.mission?.objectives ?? []).flatMap(({ id }, i) => {
      const thing = body(id) ?? sim.object(id) ?? sim.destructibles.find((d) => d.id === id)
      return thing ? [{ name: goals?.objectives[i]?.name ?? id, at: at(thing) }] : []
    }),
    exit: exit ? worldToScreen(exit[0], exit[1]) : null,
  }
}
