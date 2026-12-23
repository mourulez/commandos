// A `.PATRULLAS` patrol: a corporal walking the patrol's route and its soldiers keeping their
// places behind him. The game's AcpSargento, AcpPatrullero and AcpAndar; see
// docs/motor/patrullas.md. What it does about a commando is in squadBrain.ts.

import type { EntityPatrolCombat, EntityRoute } from '@/formats/entities'
import { patrolRoute, type RouteMemory } from './patrol'
import { aimOff, fireOff } from './soldierGun'
import { fixWatch, type Point3, watchOn } from './watch'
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
/** AcpAndar turns a soldier standing in place at most this much per tick (MSGO_MOTOR_SETDIR). */
const TURN_STEP = 5
/** AcpAndar's copy of its reference's facing follows it at most this much per tick (FUN_0053efe0). */
const FOLLOW_TURN = 2
/** A soldier in file that overtook its place stands this many ticks more (FUN_00540150, `+0x18`). */
const FILE_WAIT = 5
/** A turn of the corporal beyond this swaps the soldiers of each row (FUN_0054cd70). */
const TURN_ROUND = 135
/**
 * OURS: two facings this close count as the same. The game compares the floats exactly; here the
 * heading is recomputed in doubles every tick and can wobble in the last digits on a straight leg.
 */
const SAME_FACING = 1e-6

const radians = (deg: number) => (deg * Math.PI) / 180
/** Into [−180, 180). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180
const wrap360 = (deg: number) => ((deg % 360) + 360) % 360

/** One soldier's place: who it is measured from, and how far to the right and behind. */
export interface Place {
  ref: string
  across: number
  along: number
}

/**
 * MSGA_ORDEN_MUEVETE as the soldier keeps it: AcpPatrullero (FUN_00543dc0) passes it on to AcpAndar
 * with MSGA_ANDAR_FOLLOW (FUN_0053fa50) and MSGA_ANDAR_SETVEL.
 */
export interface Follow extends Place {
  /**
   * AcpAndar `+0x6c`: the facing the place is measured with. It starts as the reference's facing
   * when the order comes and then follows it, FOLLOW_TURN degrees a tick at most.
   */
  angle: number
  /** AcpAndar `+0x2c`: the corporal's speed when the order came, plus FOLLOW_SPEED_BONUS. */
  speed: number
  /** AcpAndar `+0x70`: in file behind another soldier (no offset across, not the corporal's). */
  file: boolean
}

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

/** A target's mode (`+0xc`): watched, or attacked. */
export const TARGET_MODE = { watched: 1, attack: 3 } as const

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
  /** The point off the route it walks to; null, none. */
  goal: [number, number] | null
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

/** What a soldier of a patrol keeps between ticks: AcpPatrullero's and AcpAndar's. */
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
  /** The point it walks to for its target; null, none. */
  goal: [number, number] | null
  /** The last order it got; null before the first. */
  follow: Follow | null
  /** AcpAndar `+0x30`: ticks at its place. */
  inPlace: number
  /** AcpAndar `+0x18`: ticks a soldier in file still stands. */
  wait: number
}

/**
 * FUN_0054c570: soldier `i`'s place. At the start (`initial`) every place hangs from the corporal,
 * in rows of `columns`. Walking, the first row hangs from the corporal and every other soldier
 * from the one in front of it in its column, `formY` behind it: they walk in file.
 */
export function formationPlace(
  i: number,
  members: readonly string[],
  f: Formation,
  initial: boolean,
): Place {
  const soldiers = members.length - 1
  const columns = Math.max(1, Math.min(f.columns, soldiers))
  const across = Math.trunc((1 - columns) * f.formX * 0.5 + (i % columns) * f.formX)
  if (initial)
    return {
      ref: members[0]!,
      across,
      along: Math.trunc((Math.trunc(i / columns) + 1) * f.formY),
    }
  if (i < columns) return { ref: members[0]!, across, along: Math.trunc(f.formY) }
  return { ref: members[1 + i - columns]!, across: 0, along: Math.trunc(f.formY) }
}

/**
 * The place's point, `across` to the right of the reference and `along` behind it, measured with
 * `angle`: the reference's facing for the corporal (FUN_00550140), AcpAndar's own copy of it for
 * the soldier (FUN_0053efe0).
 */
export function placePoint(ref: Unit, place: Place, angle = ref.angle): [number, number] {
  const a = radians(angle)
  const b = radians(angle + 90)
  return [
    ref.x + Math.cos(b) * place.across - Math.cos(a) * place.along,
    ref.y + Math.sin(b) * place.across - Math.sin(a) * place.along,
  ]
}

/**
 * FUN_0053efe0: AcpAndar's copy of its reference's facing, one tick on: FOLLOW_TURN degrees
 * towards it the short way round, or the facing itself once it is nearer than that.
 */
export function chaseFacing(copy: number, facing: number): number {
  const behind = wrap180(facing - copy)
  if (behind >= FOLLOW_TURN) return wrap360(copy + FOLLOW_TURN)
  if (behind <= -FOLLOW_TURN) return wrap360(copy - FOLLOW_TURN)
  return facing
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
 * (MSGA_PATRULLA_GETNEXTPOINT): after a conflict, and at the start too.
 */
export function changeState(squad: Squad, to: number, corporal: Unit): void {
  const m = squad.memory
  const point = to === SQUAD_STATE.route ? squad.nextPoint?.() : null
  const far = point && Math.hypot(point[0] - corporal.x, point[1] - corporal.y) > BACK_REACH
  const state = far ? SQUAD_STATE.back : to
  m.state = state
  m.ticks = 0
  m.changed = true
  m.goal = null
  m.facing = corporal.angle
  m.turning = false
  m.speed = stateSpeed(squad, state)
  for (const s of squad.soldiers.values()) s.flagged = true
}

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
  formationPlace(i, [squad.corporal, ...squad.memory.order], squad.formation, initial)

/**
 * MSGA_ORDEN_MUEVETE to the soldier `id` (FUN_00543dc0): place `i`. Every order makes it enter mode 5
 * again, even from mode 5 (FUN_00542a80): the weapon away, and its eyes on its reference. The eyes do
 * not see it unless it attacks (`sightTargets`), so that in a few ticks they go back to their sweep
 * (`stepWatch`).
 */
export function sendPlace(
  squad: Squad,
  unit: Units,
  id: string,
  i: number,
  initial: boolean,
): void {
  const place = placeNow(squad, i, initial)
  const ref = unit(place.ref)
  const u = unit(id)
  if (!ref || !u) return
  const s = squad.soldiers.get(id)!
  s.follow = {
    ...place,
    angle: ref.angle,
    speed: FOLLOW_SPEED_BONUS + squad.memory.speed,
    file: place.across === 0 && place.ref !== squad.corporal,
  }
  leaveMode(s)
  Object.assign(s, { mode: SOLDIER_MODE.follow, seen: 0, spin: 0, goal: null })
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
 * - **Soldier** (AcpAndar, FUN_00540150): every tick its copy of the reference's facing turns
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
 * ASSUMPTION: the motor goes straight to the place.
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
    goal: null,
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
        goal: null,
        follow: null,
        inPlace: 0,
        wait: 0,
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
      if (memories.get(id)!.flagged) sendPlace(squad, (of) => world.unit(of), id, i, initial)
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
      if (gathered || state.ticks > GATHER_TICKS) changeState(squad, SQUAD_STATE.route, u)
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

  const stop = (u: Unit, world: World) => {
    if (u.path.length > 0) world.order({ type: 'stop', unit: u.id })
  }
  const keepPlace = (memory: PlaceMemory, u: Unit, world: World) => {
    if (memory.mode !== SOLDIER_MODE.follow) return
    const f = memory.follow
    const ref = f && world.unit(f.ref)
    if (!f || !ref) return
    // FUN_0053efe0: the copy of the reference's facing, and the place measured with it.
    f.angle = chaseFacing(f.angle, ref.angle)
    const [px, py] = placePoint(ref, f, f.angle)
    const d = Math.hypot(px - u.x, py - u.y)
    if (f.file) {
      const toPlace = (Math.atan2(py - u.y, px - u.x) * 180) / Math.PI
      const off = wrap180(toPlace - ref.angle)
      const dr = Math.hypot(ref.x - u.x, ref.y - u.y)
      const ahead = off > 90 || off < -90 || (dr < d && dr < f.along)
      if (ahead || memory.wait !== 0) {
        memory.wait = ahead ? FILE_WAIT : memory.wait - 1
        stop(u, world)
        return
      }
    }
    let v = f.speed
    if (d > 2) v += (d - 2) / 5
    if (v < d) {
      v = Math.min(v, 2 * f.speed)
      const run = v > (d >= 10 ? 2.8 : 14)
      world.order({ type: 'moveTo', unit: u.id, x: px, y: py, run, speed: v, direct: true })
      memory.inPlace = 0
      return
    }
    if (memory.inPlace <= 5) {
      memory.inPlace++
      return
    }
    stop(u, world)
    const turn = wrap180(f.angle - u.angle)
    const step = Math.abs(turn) < TURN_STEP ? turn : Math.sign(turn) * TURN_STEP
    u.angle = wrap360(u.angle + step)
    u.heading = u.angle
  }

  return members.map((id) => ({
    memory: memories.get(id) ?? state,
    squad,
    tick(u, world) {
      if (id === state.corporal) lead(u, world)
      else keepPlace(memories.get(id)!, u, world)
    },
    motorFailed() {
      if (id === state.corporal) state.blocked = true
    },
  }))
}
