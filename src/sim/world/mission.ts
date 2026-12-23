// The mission in the world (src/sim/mission.ts, docs/motor/mision.md): who and what its lists
// name, what happens to them, and what is counted for the score.

import type { MissionGoals } from '@/formats/mission'
import { type MissionMark, type MissionState, stepMission } from '../mission'
import type { MissionEvent } from '../missionEvents'
import { MISSION_SCRIPTS } from '../missions'
import { locate } from '../nav/navMesh'
import type { MissionTally } from '../score'
import type { Sim } from './internals'

export interface MissionInit {
  goals: MissionGoals
  /** The ids of the commandos, every ally (FUN_005ac1a0). */
  commandos: readonly string[]
}

/** `.BANDO ALEMAN`. */
const GERMAN = 1

/** The objectives and vehicles that are nothing in the world, by name: `createMission` needs none. */
export function missingGoals(w: Sim, { objectives, vehicles }: MissionGoals): string[] {
  return [...objectives.map((o) => o.name), ...vehicles].filter((name) => idOf(w, name) === null)
}

/**
 * The mission of a world just made, with everything in it. Null if there is nothing called as one of
 * its objectives or vehicles (OURS): it is played with no objectives and no end, as a map whose
 * elements are not all modelled yet. The game keeps an empty record, and it cannot be won.
 */
export function createMission(w: Sim, { goals, commandos }: MissionInit): MissionState | null {
  if (missingGoals(w, goals).length > 0) return null
  const mark = (id: string, sound: MissionMark['sound'] = null): MissionMark => ({
    id,
    sound,
    marked: false,
    done: false,
  })
  const { script, parTicks, exit } = goals
  return {
    script,
    parTicks,
    exit: exit ? locate(w.mesh, exit[0], exit[1]) : -1,
    commandos: commandos.map((id) => mark(id)),
    objectives: goals.objectives.map(({ name, sound, volume, at }) =>
      mark(
        idOf(w, name)!,
        sound === null
          ? null
          : { effect: sound, volume, ...(at ? { at: [at[0], at[1]] as const } : {}) },
      ),
    ),
    vehicles: goals.vehicles.map((name) => mark(idOf(w, name)!)),
    total: {
      soldiers: w.units.filter((u) => isSoldier(w, u.id)).length,
      vehicles: w.objects.filter((o) => isVehicle(w, o.id)).length,
      buildings: w.destructibles.filter((d) => isBuilding(w, d.id)).length,
    },
    on: true,
    waiting: false,
    countdown: 0,
    pending: null,
    held: null,
    toldDead: false,
    toldVehicle: false,
    rearmed: true,
    over: false,
    ticks: 0,
    lost: 0,
    destroyed: { soldiers: 0, vehicles: 0, buildings: 0 },
    counted: new Set(),
    notices: [],
  }
}

/**
 * FUN_005ca5e0: who is called exactly so. The houses and trees of the VOL are elements too, with
 * their polygon's name. Null: nobody.
 */
function idOf(w: Sim, name: string): string | null {
  return (
    w.units.find((u) => u.name === name)?.id ??
    w.objects.find((o) => o.name === name)?.id ??
    w.destructibles.find((d) => d.id === name)?.id ??
    w.houses.find((h) => h.id === name)?.id ??
    null
  )
}

/** The mission's tick, before anyone acts. */
export function stepWorldMission(w: Sim): void {
  const m = w.mission
  if (!m) return
  const commandos = m.commandos.map(({ id }) => w.unit(id)!)
  const first = m.vehicles[0]?.id
  const vehicle = first === undefined ? undefined : (w.object(first) ?? w.unit(first))
  const view = {
    // FUN_005f4f40 looks at `bicho+0x228 & 0x1000`: acMuerte sets it in the tick after the impact,
    // when it falls (`die`), and with it takes the commando out of its vehicle. The imprisoned are
    // not modelled.
    alive: commandos.filter((u) => !u.death || u.death.phase === 'dying').length,
    inside: vehicle ? commandos.filter((u) => u.aboard?.craft === vehicle.id).length : 0,
    atExit: vehicle?.sector === m.exit,
  }
  stepMission(m, view, m.script === null ? undefined : MISSION_SCRIPTS.get(m.script))
}

/**
 * What the mission does with an event (FUN_00465300): the energy lost is added up; a commando that
 * dies is marked in its list; anything else that dies, or starts to burn, is counted by its class
 * and marked in the other two (FUN_00466650), which finishes it if it does not burn; and the end of
 * a fire finishes it (the game marks it again, FUN_00465570, and looks at whether it still acts).
 */
export function tellMission(w: Sim, event: MissionEvent): void {
  const m = w.mission
  if (!m) return
  if (event.type === 'energy') m.lost += event.lost
  else if (event.type === 'destroyed') mark(w, [m.objectives, m.vehicles], event.who, true)
  else if (event.type === 'dead') {
    if (m.commandos.some((x) => x.id === event.who)) mark(w, [m.commandos], event.who, true)
    else {
      count(w, m, event.who)
      mark(w, [m.objectives, m.vehicles], event.who, !burns(w, event.who))
    }
  }
}

/** FUN_005f4b80: only the first time does it sound. */
function mark(w: Sim, lists: MissionMark[][], who: string, done: boolean): void {
  for (const x of lists.flat()) {
    if (x.id !== who) continue
    if (!x.marked && x.sound) w.sounds.push(x.sound)
    x.marked = true
    x.done ||= done
  }
}

/** A `destroyed` comes after its `dead`. Not from a house of the MIS that falls (`houseFalls`). */
const burns = (w: Sim, id: string) =>
  !w.fallenHouses.has(id) && (w.destructibles.some((d) => d.id === id) || isVehicle(w, id))

// The classes (FUN_00467860): AcExplotaCasa, AcExplotaVeh, and acMuerte in a German soldier.

const isBuilding = (w: Sim, id: string) =>
  w.destructibles.some((d) => d.id === id && d.kind === 'house' && d.forwardTo === undefined)
const isVehicle = (w: Sim, id: string) => !!w.object(id)?.wreck
const isSoldier = (w: Sim, id: string) => {
  const u = w.unit(id)
  return !!u && u.deathCharisma !== null && u.side === GERMAN
}

/**
 * One more destroyed of its class, or of none if it has several. OURS: once each. A house of the
 * MIS that both falls with one of the map and burns by itself (CASA_CARCEL in MAPA0001) is told
 * dead twice here; in the game, falling takes its actions away and it no longer burns.
 */
function count(w: Sim, m: MissionState, id: string): void {
  if (m.counted.has(id)) return
  const kinds: (keyof MissionTally)[] = []
  if (isBuilding(w, id)) kinds.push('buildings')
  if (isVehicle(w, id)) kinds.push('vehicles')
  if (isSoldier(w, id)) kinds.push('soldiers')
  if (kinds.length !== 1) return
  m.counted.add(id)
  m.destroyed[kinds[0]!]++
}
