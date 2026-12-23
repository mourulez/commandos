// How a mission is won and lost (ClassIntendencia, docs/motor/mision.md §3 and §4): what is kept
// of it, its evaluation and what it announces. Pure: the world tells it what has died and who is
// in the vehicle (src/sim/world/mission.ts). What a mission changes is in src/sim/missions/.

import type { MissionScore, MissionTally } from './score'

/**
 * What FUN_00466870 announces, by its number:
 * - 1: won;
 * - 2: lost: all is done, but somebody has died (`ALOL`);
 * - 3: warning: all are at the way out with objectives left (`NOOB`);
 * - 4: lost: all have died (`ALMU`);
 * - 5: warning: the vehicle is lost, with objectives left (`NOES`);
 * - 6: lost: the vehicle is lost, with none left (`NOES`);
 * - 7: lost: the objectives are met after the warning 5 (`NOVE`);
 * - 8: warning: the first commando has died (`AMUC`).
 */
export type MissionCode = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

/** The ones the mission goes on after. */
const WARNINGS: ReadonlySet<MissionCode> = new Set([3, 5, 8])

/** The ticks a loss that waits, waits (`+0x2f84`): it comes out 101 after it is decided. */
export const MISSION_WAIT = 100

/** Something the mission has to tell the player. */
export interface MissionNotice {
  code: MissionCode
  /** `won` and `lost` end the mission, and nothing comes after them. */
  result: 'won' | 'lost' | 'warning'
  /** What it had counted then. */
  score: MissionScore
}

/** One of the mission's lists' records: a commando, an objective or a vehicle (§1.1). */
export interface MissionMark {
  /** Its id in the world. */
  readonly id: string
  /** What sounds when it is marked. Null: nothing. */
  readonly sound: { effect: string; volume: number; at?: readonly [number, number] } | null
  /** It has died, or has started to burn (`+0x20`). */
  marked: boolean
  /** Marked, and its fire is over: with all of a list so, the list is finished (FUN_005f5000). */
  done: boolean
}

/** All of it plain data: a save takes it (docs/motor/guardado.md). */
export interface MissionState {
  /** The mission's own rules (`MISSION_SCRIPTS`), or null. */
  readonly script: number | null
  readonly parTicks: number
  /** The sector `PUNTOHUIDA` is in (`+0xbd4`); −1: anywhere will do. */
  readonly exit: number
  /** C (`+4`), O (`+0x10`) and V (`+0x1c`). */
  readonly commandos: MissionMark[]
  readonly objectives: MissionMark[]
  readonly vehicles: MissionMark[]
  /** How many of each class there were at the start. */
  readonly total: MissionTally
  /** It is evaluated (`+0x2f80`). */
  on: boolean
  /** Waiting to announce `pending` (`+0x2f88` = 1), and the ticks left (`+0x2f84`). */
  waiting: boolean
  countdown: number
  /** `+0x2f8c`. */
  pending: MissionCode | null
  /** The end its script keeps for later (mission 1's `+0x2fac`). */
  held: MissionCode | null
  /** The warning 8 has been given (`+0x2f98`), and the 5 (`+0x2f94`). */
  toldDead: boolean
  toldVehicle: boolean
  /** A warning can come out (`+0x2f74`). */
  rearmed: boolean
  /** It has ended (`+0x2fa0`). */
  over: boolean
  /** Ticks played (`+0x968`). */
  ticks: number
  /** Energy lost (`+0xbb8`). */
  lost: number
  readonly destroyed: MissionTally
  /** Who is in `destroyed` already: a house can be told dead twice (OURS, `tellMission`). */
  readonly counted: Set<string>
  /** What it has announced since the engine last took it (`World.takeNotices`). */
  notices: MissionNotice[]
}

/** What the evaluation asks the world. */
export interface MissionView {
  /** The commandos who have not begun to fall dead (FUN_005f4f40). */
  alive: number
  /** The commandos in the first vehicle (FUN_005f5420). */
  inside: number
  /** The first vehicle is in the sector `exit` (FUN_005f4ef0). */
  atExit: boolean
}

/**
 * What a mission of the game changes of the rules (its subclass of ClassIntendencia, §5): what it
 * needs to keep goes in `MissionState`.
 */
export interface MissionScript {
  /** Method 10: false stops the announcement of `code`, and the evaluation with it. */
  allows?(m: MissionState, code: MissionCode): boolean
  /** Method 21, before the tick of every mission. */
  tick?(m: MissionState): void
}

const all = (list: readonly MissionMark[]) => list.every((x) => x.marked)
/** FUN_005f5000. */
export const finished = (list: readonly MissionMark[]) => list.every((x) => x.done)

/**
 * The mission's tick (FUN_004683f0, its script's before it), the first of the tick's actions: what
 * burns or dies in one is seen in the next. Once it has ended it does nothing more (OURS: the game
 * stops there, with its screen).
 */
export function stepMission(
  m: MissionState,
  view: MissionView,
  script: MissionScript | undefined,
): void {
  if (m.over) return
  script?.tick?.(m)
  if (m.over) return
  m.ticks++
  if (!m.on) return
  // FUN_004671c0.
  if (!m.waiting) {
    const code = evaluate(m, view)
    if (code !== null && allowed(m, code, script)) announce(m, code)
  } else if (m.countdown > 0) m.countdown--
  else if (allowed(m, m.pending!, script)) announce(m, m.pending!)
}

/** The script's say (method 10): one that is stopped turns the evaluation off. */
function allowed(m: MissionState, code: MissionCode, script: MissionScript | undefined): boolean {
  if (script?.allows?.(m, code) ?? true) return true
  m.on = false
  return false
}

/** FUN_00465660: `code` comes out when the wait is over, whatever happens in it. */
function wait(m: MissionState, code: MissionCode): null {
  m.waiting = true
  m.countdown = MISSION_WAIT
  m.pending = code
  return null
}

/** FUN_004656a0: what there is to announce now, or null. */
function evaluate(m: MissionState, { alive, inside, atExit }: MissionView): MissionCode | null {
  const { commandos, objectives, vehicles } = m
  if (alive === 0) return wait(m, 4)
  if (!m.toldDead && commandos.some((x) => x.marked)) {
    m.toldDead = true
    return 8
  }
  if (vehicles.length > 0 && all(vehicles)) {
    const left = !finished(objectives)
    if (!m.toldVehicle) return wait(m, left ? 5 : 6)
    return left ? null : wait(m, 7)
  }
  if (vehicles.length > 0 && inside !== alive) {
    m.rearmed = true
    return null
  }
  const out = vehicles.length === 0 || m.exit < 0 || atExit
  if (!all(objectives)) return vehicles.length > 0 && out ? 3 : null
  // With somebody dead it does not look at where they are.
  if (alive < commandos.length) return 2
  return out ? 1 : null
}

/**
 * FUN_00466870. A warning comes out if none has since the last time it was rearmed (FUN_00465d70);
 * the 5, whether it does or not, rearms it and goes back to evaluating. An end, once (FUN_00465e40;
 * OURS for the 1 too, which the game does not check).
 */
export function announce(m: MissionState, code: MissionCode): void {
  if (m.over) return
  const warning = WARNINGS.has(code)
  if (!warning || m.rearmed) {
    const result = warning ? 'warning' : code === 1 ? 'won' : 'lost'
    m.notices.push({ code, result, score: scoreOf(m) })
  }
  if (!warning) m.over = true
  else m.rearmed = code === 5
  if (code === 5) {
    m.toldVehicle = true
    m.waiting = false
  }
}

function scoreOf(m: MissionState): MissionScore {
  return {
    ticks: m.ticks,
    parTicks: m.parTicks,
    lost: m.lost,
    commandos: m.commandos.length,
    destroyed: { ...m.destroyed },
    total: { ...m.total },
  }
}
