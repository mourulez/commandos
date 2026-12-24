// The patrol boat's reaction (ClassAcCLancha, `acclancha`, vtable 0x6ec8c8; docs/motor/vehiculos.md
// «El ataque de la lancha»): its acLVigilar tells it of every enemy it sees (MSGA_ENEMIGO_VISTO);
// it takes the nearest live one on foot as its target, fixes the vision on it, stops the boat and
// pauses its patrol, and tells its turret where to aim every tick; once the vision loses it, it
// unpauses the patrol. Pure: the world sends its messages.

import type { Vec3 } from './shot'

/** `+0x4c`: 0 calm, 2 attacking, 3 lost (its tick puts it back to calm). (1 is not used.) */
export const CREW_STATE = { calm: 0, attacking: 2, lost: 3 } as const

export interface CrewState {
  state: number
  /** `+0x20`: its `.CARISMA` (400), what it stops the motor with. */
  readonly charisma: number
  /** `+0x54`: its target; null: none. */
  target: string | null
  /** `+0x34..+0x3c`: where it tells the turret to aim (the target's place, at the top of it). */
  aim: Vec3
  /** `+0x40`: the target's distance squared in the plane when it took it. */
  dist2: number
  /** MSGA_PATRULLA_PAUSE sent and not yet MSGA_PATRULLA_UNPAUSE: its acPatrulla stands still. */
  paused: boolean
}

export function createCrew(charisma: number): CrewState {
  return { state: CREW_STATE.calm, charisma, target: null, aim: [0, 0, 0], dist2: 0, paused: false }
}

/** An element its acLVigilar saw (MSGA_ENEMIGO_VISTO: the element and its place). */
export interface CrewSeen {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  /** Its volume's height (`bicho+0x58`): the aim goes to its top. */
  readonly height: number
  /** FL_MUERTO (`+0x228 & 0x1000`): dying or dead. */
  readonly dead: boolean
  /** `*(bicho+0x180)` = 2: detained by a patrol. */
  readonly detained: boolean
  /**
   * In the raft. In the game it is never told of them: whoever gets into a vehicle leaves the lists
   * the vision looks in (FUN_005375c0), but at a machine-gun nest. OURS: here they are still seen.
   */
  readonly aboard: boolean
}

/** What the crew asks of the world. */
export interface CrewHost {
  /** The boat's point. */
  readonly x: number
  readonly y: number
  /** MSGA_FIJAR_VISTA(name, point) to its acLVigilar. */
  fixVision(id: string, at: Vec3): void
  /** MSGA_TORRETA_APUNTA(point) to its turret. */
  turretAim(at: Vec3): void
  /** It moved in the last tick (FUN_0055af50: its simulator's step, > 0). */
  readonly moving: boolean
  /** MSGO_MOTOR_PARAR to its motor, with its charisma. */
  stopMotor(charisma: number): void
  /** MSGA_VIGILAR_ON to its acLVigilar. */
  watchOn(): void
}

/**
 * FUN_004f7d30: it takes the element as its target (MSGA_MI_VISTA_ES_INTERESANTE, not modelled),
 * aims at the top of it, keeps its distance in the plane and fixes the vision on it (state 2).
 */
function take(c: CrewState, e: CrewSeen, host: CrewHost): void {
  c.target = e.id
  c.aim = [e.x, e.y, e.z + e.height]
  c.dist2 = (e.x - host.x) ** 2 + (e.y - host.y) ** 2
  host.fixVision(e.id, c.aim)
  c.state = CREW_STATE.attacking
}

/**
 * MSGA_ENEMIGO_VISTO(element, place) (FUN_004f81c0 → FUN_004f7f80): a dying or dead one that is
 * its target is lost (state 3); one detained is not taken. Another one is taken only if it
 * has none, or if it is nearer than the target was when taken; its own target, again wherever it
 * is now (its place is never the aim, which is at its top).
 */
export function crewSees(c: CrewState, e: CrewSeen, host: CrewHost): void {
  if (e.dead) {
    if (e.id === c.target) c.state = CREW_STATE.lost
    return
  }
  if (e.detained || e.aboard) return
  if (e.id !== c.target) {
    if (c.target !== null && c.dist2 <= (e.x - host.x) ** 2 + (e.y - host.y) ** 2) return
    take(c, e, host)
    return
  }
  if (c.aim[0] !== e.x || c.aim[1] !== e.y || c.aim[2] !== e.z) take(c, e, host)
}

/** MSGA_ENEMIGO_PERDIDODEVISTA: no target (MSGA_MI_VISTA_YANO_ES_INTERESANTE), lost (state 3). */
export function crewLost(c: CrewState): void {
  c.target = null
  c.state = CREW_STATE.lost
}

/**
 * Its tick (FUN_004f8050). Attacking (FUN_004f7950): MSGA_TORRETA_APUNTA at its aim; if the boat
 * is moving, MSGO_MOTOR_PARAR and MSGA_PATRULLA_PAUSE. Lost: MSGA_VIGILAR_ON and
 * MSGA_PATRULLA_UNPAUSE, and calm.
 */
export function stepCrew(c: CrewState, host: CrewHost): void {
  if (c.state === CREW_STATE.attacking) {
    if (c.target === null) return
    host.turretAim(c.aim)
    if (host.moving) {
      host.stopMotor(c.charisma)
      c.paused = true
    }
  } else if (c.state === CREW_STATE.lost) {
    host.watchOn()
    c.paused = false
    c.target = null
    c.state = CREW_STATE.calm
  }
}
