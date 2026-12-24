// A `.PATRULLAS` patrol: a corporal walking the patrol's route and its soldiers keeping their
// places behind him. The game's AcpSargento and AcpPatrullero; see docs/motor/patrullas.md. How
// they walk is walkOrder.ts's, and what they do about a commando, squadBrain.ts's.

import type { EntityPatrolCombat, EntityRoute } from '@/formats/entities'
import { patrolRoute, type RouteMemory } from './patrol'
import { aimOff, fireOff } from './soldierGun'
import { fixWatch, type Point3, watchOn } from './watch'
import {
  type Follow,
  freshWalk,
  type Place,
  placePoint,
  tickWalk,
  walkFailed,
  walkFollow,
  walkGo,
  type WalkHost,
  type WalkMemory,
  walkPause,
  walkResume,
  walkStop,
} from './walkOrder'
import type { Behaviour, Unit, World } from './world'

export interface Formation {
  /** `.NCOLUMNS`, `.FORMX` (across), `.FORMY` (along), world units. */
  columns: number
  formX: number
  formY: number
}

/** A soldier's follow speed is the corporal's plus this (FUN_0054c570, the double at 0x6dcdb8). */
const FOLLOW_SPEED_BONUS = 0.5
/** The corporal's speed off the route (FUN_00547c10, 0x6f0928), and with targets. */
const CORPORAL_SPEED = 1.25
const CONFLICT_SPEED = 1.5
/** The corporal waits for the soldiers at the start until they are this close, or this long. */
const GATHERED = 2
const GATHER_TICKS = 80
/** Gathering, the places go again to whoever is nearest every so many ticks (FUN_00550f60). */
const REGROUP_TICKS = 10
/** Farther than this from its point of the route, it goes back to it first (FUN_00547c10). */
export const BACK_REACH = 10
/** A turn of the corporal beyond this swaps the soldiers of each row (FUN_0054cd70). */
const TURN_ROUND = 135
/** With targets, the ones behind the corporal are so many times `formY` farther (FUN_0054c570). */
const ROOM_FOR_PRISONERS = 1.5
/**
 * OURS: two facings this close count as the same. The game compares the floats exactly; here the
 * heading is recomputed in doubles every tick and can wobble in the last digits on a straight leg.
 */
const SAME_FACING = 1e-6

/** Into [−180, 180). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** AcpSargento's states (`+0x28`): the ones of the port, with the game's numbers. */
export const SQUAD_STATE = {
  /** Standing until its soldiers are in their places. */
  gather: 0,
  /** Walking to the point of the route it was going to, in formation. */
  back: 1,
  /** On its route. */
  route: 2,
  /** To a body one of the patrol has seen, in formation. */
  going: 6,
  /** Standing, the corporal turning round once to look about. */
  looking: 7,
  /** Targets, and soldiers to send for them. */
  conflict: 9,
  /** Alone and in calm: to one of the ways out of the map. */
  leaving: 0xf,
  /** Targets and no soldiers. */
  killing: 0x11,
} as const

/** AcpPatrullero's modes (`+0x28`). */
export const SOLDIER_MODE = {
  /** Standing, after looking for its target in vain. */
  idle: 0,
  /** At its place in the formation. */
  follow: 5,
  /** Going for its target. */
  going: 6,
  aiming: 7,
  firing: 8,
} as const

/** A target's mode (`+0xc`): his prisoner, watched, or attacked. */
export const TARGET_MODE = { arrested: 0, watched: 1, attack: 3 } as const

/** One of the corporal's targets (a record of `0x34`, from `+0x380`). */
export interface SquadTarget {
  id: string
  /** One of TARGET_MODE. */
  mode: number
  /** Where it was last seen (`+0x10`), and where the one who saw it was (`+0x1c`). */
  at: Point3
  by: Point3
  /** `+0x28`: ticks nobody has seen it; 0, seen in this one. */
  unseen: number
  /** Its mode has just changed: the ones going for it get a new order. */
  changed: boolean
}

/** MSGA_ORDEN_IRAPORALIADO and MSGA_ORDEN_ATACARALIADO as the soldier keeps them (`+0x70`). */
export interface TargetOrder {
  target: string
  /** Where its target is, as far as this soldier knows, and where the one who saw it was. */
  at: Point3
  by: Point3
  /** Its point round the target, from it. */
  offset: [number, number]
  /** It may aim from where it is. */
  fireNow: boolean
}

/** What AcpSargento keeps between ticks. */
export interface CorporalMemory {
  kind: 'corporal'
  /** Who he is now: the first of the patrol, and then his successors (`succeed`). */
  corporal: string
  /** `+0x98`: the casualties, a soldier who takes the corporal's place too. */
  casualties: number
  /** `+0x48`: 0, no German body seen yet; 1, one, and he still has to say ALRM; 2, said. */
  body: number
  /** `+0xbc`: where he goes in the states 6 and 0xf. */
  destination: Point3 | null
  /** One of SQUAD_STATE. */
  state: number
  /** `+0x18`: ticks in the state (walking, they start again after 120). */
  ticks: number
  targets: SquadTarget[]
  /** Its AcpAndar's: how it walks off the route. */
  walk: WalkMemory
  /** `+0x80`, and the turn round under way (`+0x84`, `+0x7c`). */
  facing: number
  turning: boolean
  turnFrom: number
  /** `+0x30` = 0: the tick of a change of state, when the order flags stay up. */
  changed: boolean
  /**
   * `+0x78`: his motor has failed since his last tick (FUN_005511a0). On the route, he turns it
   * round (FUN_0054cd70); in any other state it goes with the tick (FUN_00552740).
   */
  blocked: boolean
  /** `+0x64`: his speed, the one of his state (FUN_00546170). */
  speed: number
  /**
   * `+0x60`: his speed on the route, the last leg's (MSGA_ROUTE_CHANGED). CORPORAL_SPEED until he
   * gets to the first point: acPatrulla announces the leg to it when it is read, and AcpSargento
   * has not been made yet then (FUN_004684d0).
   */
  legSpeed: number
  /** The soldiers in formation order: FUN_00549430 swaps them within each row. */
  order: string[]
  /** Its acPatrulla's; null without a route. */
  route: RouteMemory | null
}

/** What a soldier of a patrol keeps between ticks: AcpPatrullero's. */
export interface PlaceMemory {
  kind: 'place'
  /** The corporal's record of it: a new order for it (bit 0 of `+0x13c`). */
  flagged: boolean
  /** The corporal's: the target it goes for (`+0x128`), its point round it, and that it aims. */
  target: string | null
  offset: [number, number]
  aiming: boolean
  /** One of SOLDIER_MODE. */
  mode: number
  /** `+0x2c`, FL_VIS_ALEMAN_ATACANDO: its mark of attacking, a change of mode late (`leaveMode`). */
  attacking: boolean
  /** Its last order to go for a target or to fire at it. */
  order: TargetOrder | null
  /** `+0x6c`: how many times it has seen its target since; the order counts as one, losing it, 0. */
  seen: number
  /** Ticks of its turn on the spot, looking for its target; 0, not turning. */
  spin: number
  /** Its AcpAndar's. */
  walk: WalkMemory
}

/**
 * FUN_0054c570: soldier `i`'s place. At the start (`initial`) every place hangs from the corporal,
 * in rows of `columns`. Walking, the first row hangs from the corporal and every other soldier
 * from the one in front of it in its column, `formY` behind it: they walk in file. While the patrol
 * has `targets`, whoever they are, the places that hang from the corporal leave room behind him for
 * the prisoners.
 */
export function formationPlace(
  i: number,
  members: readonly string[],
  f: Formation,
  initial: boolean,
  targets = false,
): Place {
  const room = targets ? Math.trunc(ROOM_FOR_PRISONERS * f.formY) : 0
  const soldiers = members.length - 1
  const columns = Math.max(1, Math.min(f.columns, soldiers))
  const across = Math.trunc((1 - columns) * f.formX * 0.5 + (i % columns) * f.formX)
  if (initial)
    return {
      ref: members[0]!,
      across,
      along: Math.trunc((Math.trunc(i / columns) + 1) * f.formY) + room,
    }
  if (i < columns) return { ref: members[0]!, across, along: Math.trunc(f.formY) + room }
  return { ref: members[1 + i - columns]!, across: 0, along: Math.trunc(f.formY) }
}

/**
 * FUN_00550290: the place of the prisoner who is target `i` of `n`, prisoners or not, behind the
 * corporal: alone, in the middle; if not, spread over `formX`.
 */
export function prisonerPlace(corporal: string, i: number, n: number, f: Formation): Place {
  const across = n > 1 ? Math.trunc((2 * f.formX * i) / (n - 1) - f.formX) >> 1 : 0
  return { ref: corporal, across, along: Math.trunc(f.formY) }
}

/**
 * FUN_00549430: reverses the soldiers of every row (`columns` of them, the last row maybe fewer),
 * so that the one on the left goes to the right. Nothing with a single column. The rows keep their
 * order. The game also flags them all for a new MSGA_ORDEN_MUEVETE.
 */
export function swapRows(order: string[], columns: number): void {
  const cols = Math.min(columns, order.length)
  if (cols <= 1) return
  for (let start = 0; start < order.length; start += cols) {
    const row = order.slice(start, start + cols).reverse()
    order.splice(start, row.length, ...row)
  }
}

/** A patrol: its data and what it keeps, which its members' behaviours share. */
export interface Squad {
  /** Who the corporal is now (`CorporalMemory.corporal`). */
  readonly corporal: string
  readonly formation: Formation
  /** How it fights; null: it does not. */
  readonly combat: EntityPatrolCombat | null
  /**
   * The corporal's memory, whoever he is, and the soldiers', the ones' too who have died or who
   * are the corporal now. The save keeps the first one with the patrol's first member.
   */
  readonly memory: CorporalMemory
  readonly soldiers: ReadonlyMap<string, PlaceMemory>
  /** MSGA_PATRULLA_GETNEXTPOINT to its acPatrulla; null without a route. */
  readonly nextPoint: (() => [number, number, number]) | null
}

type Units = (id: string) => Unit | undefined

/** FUN_00546170: the corporal's speed in a state. */
function stateSpeed(squad: Squad, state: number): number {
  switch (state) {
    case SQUAD_STATE.route:
      return squad.memory.legSpeed
    case SQUAD_STATE.conflict:
    case SQUAD_STATE.killing:
      return CONFLICT_SPEED
    default:
      return CORPORAL_SPEED
  }
}

/**
 * FUN_00547c10: another state. Every soldier gets a new order, and no turn is under way. On his
 * route (2) he goes first, state 1, to the point he was going to if it is more than BACK_REACH away
 * (MSGA_PATRULLA_GETNEXTPOINT): after a conflict, and at the start too. Its AcpAndar gets its order
 * here, once: to that point or to his destination (MSGA_ANDAR_IRA), to stand (MSGA_ANDAR_STOP), or
 * none, on the route and gathering (MSGA_ANDAR_PAUSE).
 */
export function changeState(squad: Squad, to: number, corporal: Unit, host: WalkHost): void {
  const m = squad.memory
  const point = to === SQUAD_STATE.route ? squad.nextPoint?.() : null
  const far = point && Math.hypot(point[0] - corporal.x, point[1] - corporal.y) > BACK_REACH
  const state = far ? SQUAD_STATE.back : to
  m.state = state
  m.ticks = 0
  m.changed = true
  sendWalk(m, corporal, far ? point : null, host)
  m.facing = corporal.angle
  m.turning = false
  m.speed = stateSpeed(squad, state)
  m.walk.speed = m.speed
  for (const s of squad.soldiers.values()) s.flagged = true
}

/** What FUN_00547c10 sends to his AcpAndar, with `back` the point of the route he goes back to. */
function sendWalk(m: CorporalMemory, u: Unit, back: Point3 | null, host: WalkHost): void {
  if (m.state === SQUAD_STATE.gather || m.state === SQUAD_STATE.route) {
    walkPause(m.walk, u, host)
    return
  }
  walkResume(m.walk)
  const to = m.state === SQUAD_STATE.back ? back : marches(m.state) ? m.destination : null
  if (to) walkGo(m.walk, u, to, false, host)
  else walkStop(m.walk, u, host)
}

const marches = (state: number) => state === SQUAD_STATE.going || state === SQUAD_STATE.leaving

/** The end of FUN_00552740: the order flags come down, but in the tick of a change of state. */
export function endTick(squad: Squad): void {
  if (!squad.memory.changed) for (const s of squad.soldiers.values()) s.flagged = false
  squad.memory.changed = false
}

/**
 * FUN_0054aa40 → FUN_005497b0: a soldier leaves the formation, dead or to be the corporal. The ones
 * behind him move up a place, they all get a new order, and the casualties go up.
 */
export function leaveFormation(squad: Squad, id: string): void {
  const { order } = squad.memory
  const i = order.indexOf(id)
  if (i < 0) return
  order.splice(i, 1)
  squad.memory.casualties++
  for (const other of order) squad.soldiers.get(other)!.flagged = true
}

/** MSGA_APUNTAR_OFF and MSGA_DISPARAR_OFF: the weapon away. */
export function weaponAway(u: Unit): void {
  if (!u.gun) return
  aimOff(u.gun)
  fireOff(u.gun)
}

/**
 * What FUN_00542a80 does before every change of mode (FUN_00541fd0): the mark of attacking goes by
 * the mode it leaves, aiming or firing, and so it is always a change late.
 */
export function leaveMode(s: PlaceMemory): void {
  s.attacking = s.mode === SOLDIER_MODE.aiming || s.mode === SOLDIER_MODE.firing
}

/** Soldier `i`'s place, with the soldiers in formation now. */
const placeNow = (squad: Squad, i: number, initial: boolean) =>
  formationPlace(
    i,
    [squad.corporal, ...squad.memory.order],
    squad.formation,
    initial,
    squad.memory.targets.length > 0,
  )

/**
 * MSGA_ORDEN_MUEVETE to the soldier `id` (FUN_00543dc0): place `i`. Every order makes it enter mode 5
 * again, even from mode 5 (FUN_00542a80): the weapon away, and its eyes on its reference. The eyes do
 * not see it unless it attacks (`sightTargets`), so that in a few ticks they go back to their sweep
 * (`stepWatch`).
 */
export function sendPlace(
  squad: Squad,
  id: string,
  i: number,
  initial: boolean,
  host: WalkHost,
): void {
  const place = placeNow(squad, i, initial)
  const ref = host.unit(place.ref)
  const u = host.unit(id)
  if (!ref || !u) return
  const s = squad.soldiers.get(id)!
  const follow: Follow = {
    ...place,
    angle: ref.angle,
    file: place.across === 0 && place.ref !== squad.corporal,
  }
  walkFollow(s.walk, u, follow, FOLLOW_SPEED_BONUS + squad.memory.speed, host)
  leaveMode(s)
  Object.assign(s, { mode: SOLDIER_MODE.follow, seen: 0, spin: 0 })
  weaponAway(u)
  if (!u.watch) return
  watchOn(u.watch)
  fixWatch(u.watch, ref.id, [ref.x, ref.y, ref.z])
}

/**
 * FUN_00550c80: each place, in order, to the soldier nearest it of the ones left (the first, if
 * two are as near), and a new order to all of them.
 */
export function regroup(squad: Squad, unit: Units): void {
  const { order } = squad.memory
  const left = [...order]
  const places = order.map((_, i) => {
    const place = placeNow(squad, i, true)
    const ref = unit(place.ref)
    return ref ? placePoint(ref, place) : null
  })
  places.forEach((point, i) => {
    let best = 0
    let near = Infinity
    left.forEach((id, j) => {
      const u = unit(id)
      if (!u || !point) return
      const d = (u.x - point[0]) ** 2 + (u.y - point[1]) ** 2
      if (d >= near) return
      near = d
      best = j
    })
    order[i] = left.splice(best, 1)[0]!
    squad.soldiers.get(order[i]!)!.flagged = true
  })
}

/**
 * The behaviours of a patrol: `members[0]` is the corporal at the start, the rest its soldiers in
 * order. Each one's tick is the corporal's while it is the corporal (`CorporalMemory.corporal`).
 *
 * - **Corporal** (AcpSargento, FUN_00552740): in state 0 (FUN_00550f60) it stands until every
 *   soldier is within 2 of its starting place, or for 80 ticks; every 10 ticks the places go to
 *   whoever is nearest (FUN_00550c80). Then state 1 if the point of the route it was going to is
 *   more than 10 away, a march to that point (squadBrain.ts walks it), and state 2, the route with
 *   acPatrulla. So it does at the start, and back from a conflict. The states 6 and 0xf are marches
 *   too, to a body and out of the map. Walking (FUN_0054cd70) it stops for the tick whenever a soldier of the first row
 *   is farther than `formX + formY` from its place, but only in the first 30 ticks of every 120
 *   (FUN_00549380).
 * - **Orders** (MSGA_ORDEN_MUEVETE): the corporal sends each soldier its place only while the
 *   soldier's flag (bit 0 of `+0x13c`) is up: when it registers (FUN_005495f0), when the corporal
 *   changes state (FUN_00547c10), gathering when it shares out the places, and when the rows swap.
 *   The flags come down
 *   at the end of the tick (FUN_00552740), except in the tick of a change of state. The order
 *   carries the place, the reference's facing then, and the speed: the corporal's (`+0x64`) plus
 *   0.5. The corporal's is the last leg's on the route (MSGA_ROUTE_CHANGED), 1.25 before and off
 *   it; the soldier keeps the one of its order until the next.
 * - **Soldier** (AcpAndar, walkOrder.ts): every tick its copy of the reference's facing turns
 *   towards the reference's, 2° at most, and the place is measured with it: when the corporal
 *   turns a corner, the places swing round slowly instead of jumping. With `d` the distance to
 *   the place and `s` the order's speed, its speed is `s`, plus `(d − 2)/5` beyond 2. While that
 *   is less than `d` it walks to the place (MSGO_MOTOR_GOTO) at that speed, `2s` at most,
 *   running if it is above 2.8 and `d` at least 10. Otherwise, after 5 ticks there, it stops and
 *   turns towards its copy of the facing, 5° a tick. A soldier in file stops instead, and stands
 *   5 ticks more, while its place lies more than 90° away from where its reference faces or it is
 *   nearer its reference than both its place and `along`: it has overtaken it.
 * - **Turning round** (FUN_0054cd70): the corporal remembers its facing of the last tick
 *   (`+0x80`). When it starts to change it keeps the facing it had (`+0x7c`, flag `+0x84`); when two
 *   ticks in a row agree again, the turn is over, and if it was beyond 135° the soldiers of each row
 *   swap places (FUN_00549430): left and right of the corporal swap when it faces the other way, so
 *   this keeps every soldier on its side of the march instead of crossing over.
 *
 * - **The dead** (acMuerte): a soldier that dies leaves the formation (`leaveFormation`), and the
 *   corporal's place goes to one of his soldiers (squadBrain.ts, `succeed`). The dead's own
 *   behaviour no longer runs (`World`).
 * - **A conflict** and **looking about** are squadBrain.ts's: the corporal's, and the soldiers' in
 *   modes 6 to 8.
 *
 * With a wall or a CHOQ volume in the way of its place it goes there along a route, and with its motor
 * against something it cannot go round, too (`tickWalk`).
 */
export function squadBehaviours(
  members: readonly string[],
  route: EntityRoute | undefined,
  formation: Formation,
  combat: EntityPatrolCombat | null = null,
): Behaviour[] {
  const soldiers = members.slice(1)
  const walk = route
    ? patrolRoute(route, (speed) => {
        // Not the leg to the first point: AcpSargento was not there to hear it (`legSpeed`).
        if (walk!.memory.state === 'start') return
        state.legSpeed = speed
        state.speed = speed
      })
    : null
  const state: CorporalMemory = {
    kind: 'corporal',
    corporal: members[0]!,
    casualties: 0,
    body: 0,
    destination: null,
    state: SQUAD_STATE.gather,
    ticks: 0,
    targets: [],
    walk: freshWalk(),
    facing: 0,
    turning: false,
    turnFrom: 0,
    changed: true,
    blocked: false,
    speed: CORPORAL_SPEED,
    legSpeed: CORPORAL_SPEED,
    order: [...soldiers],
    route: walk?.memory ?? null,
  }
  /** The soldiers' own, by id. FUN_005495f0 raises each one's order flag when it registers. */
  const memories = new Map<string, PlaceMemory>(
    soldiers.map((id) => [
      id,
      {
        kind: 'place',
        flagged: true,
        target: null,
        offset: [0, 0],
        aiming: false,
        mode: SOLDIER_MODE.follow,
        attacking: false,
        order: null,
        seen: 0,
        spin: 0,
        walk: freshWalk(),
      },
    ]),
  )
  const squad: Squad = {
    get corporal() {
      return state.corporal
    },
    formation,
    combat,
    memory: state,
    soldiers: memories,
    nextPoint: walk?.nextPoint ? () => walk.nextPoint!() : null,
  }

  const placeOf = (world: World, i: number, initial: boolean) => {
    const place = placeNow(squad, i, initial)
    const ref = world.unit(place.ref)
    return ref ? { ref, point: placePoint(ref, place) } : null
  }

  /** The MSGA_ORDEN_MUEVETE loop of FUN_00550f60 and FUN_0054cd70. */
  const sendOrders = (world: World, initial: boolean) => {
    state.order.forEach((id, i) => {
      if (memories.get(id)!.flagged) sendPlace(squad, id, i, initial, world.walkHost())
    })
  }

  const lead = (u: Unit, world: World) => {
    const units = (id: string) => world.unit(id)
    const { blocked } = state
    state.blocked = false
    // With targets, and looking about, all of it is squadBrain.ts's.
    if (
      state.state === SQUAD_STATE.looking ||
      state.state === SQUAD_STATE.conflict ||
      state.state === SQUAD_STATE.killing
    )
      return
    state.ticks++
    if (state.state === SQUAD_STATE.gather) {
      u.held = true
      if (state.ticks % REGROUP_TICKS === 0) regroup(squad, units)
      const gathered = state.order.every((id, i) => {
        const s = world.unit(id)
        const p = placeOf(world, i, true)
        return !s || !p || Math.hypot(s.x - p.point[0], s.y - p.point[1]) < GATHERED
      })
      if (gathered || state.ticks > GATHER_TICKS)
        changeState(squad, SQUAD_STATE.route, u, world.walkHost())
      sendOrders(world, true)
      endTick(squad)
      return
    }
    // The facing of the corporal against the last tick's: the end of a turn round swaps rows.
    const same = Math.abs(wrap180(u.angle - state.facing)) < SAME_FACING
    if (!state.turning) {
      if (!same) {
        state.turning = true
        state.turnFrom = state.facing
      }
    } else if (same) {
      if (Math.abs(wrap180(u.angle - state.turnFrom)) > TURN_ROUND) {
        swapRows(state.order, formation.columns)
        for (const m of memories.values()) m.flagged = true
      }
      state.turning = false
    }
    state.facing = u.angle
    sendOrders(world, false)
    const front = Math.max(1, Math.min(formation.columns, state.order.length))
    const lagging = state.order.slice(0, front).some((id, i) => {
      const s = world.unit(id)
      const p = placeOf(world, i, false)
      if (!s || !p) return false
      const far = Math.hypot(s.x - p.point[0], s.y - p.point[1])
      return formation.formX + formation.formY < far && state.ticks < 30
    })
    if (state.ticks > 120) state.ticks = 0
    if (state.state === SQUAD_STATE.route) {
      walk?.tick(u, world)
      if (blocked) walk?.invert?.(u, world)
    }
    if (lagging) u.held = true
    endTick(squad)
  }

  /** Its AcpAndar's; the corporal's is one, whoever he is. */
  const walkOf = (id: string) => (id === state.corporal ? state.walk : memories.get(id)!.walk)

  return members.map((id) => ({
    memory: memories.get(id) ?? state,
    squad,
    tick(u, world) {
      if (id === state.corporal) lead(u, world)
      tickWalk(walkOf(id), u, world.walkHost())
    },
    motorFailed(failure) {
      if (id === state.corporal) state.blocked = true
      walkFailed(walkOf(id), failure)
    },
  }))
}
