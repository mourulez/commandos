// A `.PATRULLAS` patrol: a corporal walking the patrol's route and its soldiers keeping their
// places behind him. The game's AcpSargento, AcpPatrullero and AcpAndar; see
// docs/motor/patrullas.md.

import type { EntityRoute } from '@/formats/entities'
import { patrolRoute, type RouteMemory } from './patrol'
import type { Behaviour, Unit, World } from './world'

export interface Formation {
  /** `.NCOLUMNS`, `.FORMX` (across), `.FORMY` (along), world units. */
  columns: number
  formX: number
  formY: number
}

/** A soldier's follow speed is the corporal's plus this (FUN_0054c570, the double at 0x6dcdb8). */
const FOLLOW_SPEED_BONUS = 0.5
/** The corporal's speed when it sets off without a route leg (FUN_00547c10, 0x6f0928). */
const CORPORAL_SPEED = 1.25
/** The corporal waits for the soldiers at the start until they are this close, or this long. */
const GATHERED = 2
const GATHER_TICKS = 80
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

/** What AcpSargento keeps between ticks. */
export interface CorporalMemory {
  kind: 'corporal'
  marching: boolean
  /** `+0x18`. */
  ticks: number
  /** `+0x80`, and the turn round under way (`+0x84`, `+0x7c`). */
  facing: number
  turning: boolean
  turnFrom: number
  /** `+0x30` = 0: the tick of a change of state, when the order flags stay up. */
  changed: boolean
  /** `+0x64`: the speed of the corporal's leg. */
  speed: number
  /** The soldiers in formation order: FUN_00549430 swaps them within each row. */
  order: string[]
  /** Its acPatrulla's; null without a route. */
  route: RouteMemory | null
}

/** What a soldier of a patrol keeps between ticks: AcpPatrullero's and AcpAndar's. */
export interface PlaceMemory {
  kind: 'place'
  /** The corporal has a new order for it (bit 0 of `+0x13c`). */
  flagged: boolean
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

/**
 * The behaviours of a patrol: `members[0]` is the corporal, the rest its soldiers in order.
 *
 * - **Corporal** (AcpSargento, FUN_00552740): in state 0 (FUN_00550f60) it stands until every
 *   soldier is within 2 of its starting place, or for 80 ticks, then walks the route with
 *   acPatrulla. Walking (FUN_0054cd70) it stops for the tick whenever a soldier of the first row
 *   is farther than `formX + formY` from its place, but only in the first 30 ticks of every 120
 *   (FUN_00549380).
 * - **Orders** (MSGA_ORDEN_MUEVETE): the corporal sends each soldier its place only while the
 *   soldier's flag (bit 0 of `+0x13c`) is up: when it registers (FUN_005495f0), when the corporal
 *   changes state (FUN_00547c10, here when it sets off) and when the rows swap. The flags come down
 *   at the end of the tick (FUN_00552740), except in the tick of a change of state. The order
 *   carries the place, the reference's facing then, and the speed: the corporal's (`+0x64`, the
 *   speed of its leg, MSGA_ROUTE_CHANGED) plus 0.5.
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
 * - **The dead** (acMuerte): a soldier that dies leaves the formation (the others close up: they
 *   all get a new order, and nobody waits for it or walks behind it). The corporal dead, its
 *   soldiers stop where they are (OURS: the game sends MSG_DESORGANIZAR, and what the corporal's
 *   soldiers do with it has not been read). The dead's own behaviour no longer runs (`World`).
 *
 * ASSUMPTIONS: the counter of the corporal (`+0x18`) starts again when it sets off, and so does
 * its remembered facing; before its first leg the corporal's speed is that of the leg to its
 * first point (acPatrulla sends it when it starts); the motor goes straight to the place;
 * NONSTOP, LOOKBACK and the "interesting views" (`+0x9c`) are not used.
 */
export function squadBehaviours(
  members: readonly string[],
  route: EntityRoute | undefined,
  formation: Formation,
): Behaviour[] {
  const soldiers = members.slice(1)
  const walk = route
    ? patrolRoute(route, (speed) => {
        state.speed = speed
      })
    : null
  const state: CorporalMemory = {
    kind: 'corporal',
    marching: false,
    ticks: 0,
    facing: 0,
    turning: false,
    turnFrom: 0,
    changed: true,
    speed: route?.points[0]?.speed ?? CORPORAL_SPEED,
    order: [...soldiers],
    route: walk?.memory ?? null,
  }
  /** The soldiers' own, by id. FUN_005495f0 raises each one's order flag when it registers. */
  const memories = new Map<string, PlaceMemory>(
    soldiers.map((id) => [id, { kind: 'place', flagged: true, follow: null, inPlace: 0, wait: 0 }]),
  )
  const flag = (ids: readonly string[]) => {
    for (const id of ids) memories.get(id)!.flagged = true
  }

  const placeOf = (world: World, i: number, initial: boolean) => {
    const place = formationPlace(i, [members[0]!, ...state.order], formation, initial)
    const ref = world.unit(place.ref)
    return ref ? { ref, point: placePoint(ref, place) } : null
  }

  /** The MSGA_ORDEN_MUEVETE loop of FUN_00550f60 and FUN_0054cd70. */
  const sendOrders = (world: World, initial: boolean) => {
    state.order.forEach((id, i) => {
      const memory = memories.get(id)!
      if (!memory.flagged) return
      const place = formationPlace(i, [members[0]!, ...state.order], formation, initial)
      const ref = world.unit(place.ref)
      if (!ref) return
      memory.follow = {
        ...place,
        angle: ref.angle,
        speed: FOLLOW_SPEED_BONUS + state.speed,
        file: place.across === 0 && place.ref !== members[0],
      }
    })
  }

  /** FUN_00547c10: every soldier gets a new order. */
  const changeState = () => {
    flag(soldiers)
    state.ticks = 0
    state.changed = true
  }

  /** The end of FUN_00552740. */
  const endTick = () => {
    if (!state.changed) for (const m of memories.values()) m.flagged = false
    state.changed = false
  }

  /** The dead leave the formation, and the rest get their new places. */
  const closeUp = (world: World) => {
    const alive = state.order.filter((id) => !world.unit(id)?.death)
    if (alive.length === state.order.length) return
    state.order.splice(0, state.order.length, ...alive)
    flag(state.order)
  }

  const corporal: Behaviour = {
    memory: state,
    tick(u, world) {
      closeUp(world)
      state.ticks++
      if (!state.marching) {
        u.held = true
        const gathered = state.order.every((id, i) => {
          const s = world.unit(id)
          const p = placeOf(world, i, true)
          return !s || !p || Math.hypot(s.x - p.point[0], s.y - p.point[1]) < GATHERED
        })
        if (gathered || state.ticks > GATHER_TICKS) {
          state.marching = true
          state.facing = u.angle
          changeState()
        }
        sendOrders(world, true)
        endTick()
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
          flag(soldiers)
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
      walk?.tick(u, world)
      if (lagging) u.held = true
      endTick()
    },
  }

  const soldier = (id: string): Behaviour => {
    const memory = memories.get(id)!
    const stop = (u: Unit, world: World) => {
      if (u.path.length > 0) world.order({ type: 'stop', unit: u.id })
    }
    return {
      memory,
      tick(u, world) {
        // Without the corporal, it stays where it is.
        if (world.unit(members[0]!)?.death) {
          stop(u, world)
          return
        }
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
      },
    }
  }

  return [corporal, ...soldiers.map(soldier)]
}
