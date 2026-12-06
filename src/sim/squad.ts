// A `.PATRULLAS` patrol: a corporal walking the patrol's route and its soldiers keeping their
// places behind him. The game's AcpSargento, AcpPatrullero and AcpAndar; see
// docs/motor/patrullas.md.

import type { EntityRoute } from '@/formats/entities'
import { patrolRoute } from './patrol'
import type { Behaviour, Unit, World } from './world'

export interface Formation {
  /** `.NCOLUMNS`, `.FORMX` (across), `.FORMY` (along), world units. */
  columns: number
  formX: number
  formY: number
}

/** AcpAndar's walking speed (u/tick, the float at 0x6dc054 its init FUN_0053f4b0 takes). */
const FOLLOW_SPEED = 2.5
/** The corporal waits for the soldiers at the start until they are this close, or this long. */
const GATHERED = 2
const GATHER_TICKS = 80
/** AcpAndar turns a soldier standing in place at most this much per tick (MSGO_MOTOR_SETDIR). */
const TURN_STEP = 5

const radians = (deg: number) => (deg * Math.PI) / 180
/** Into [−180, 180). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** One soldier's place: who it is measured from, and how far to the right and behind. */
interface Place {
  ref: string
  across: number
  along: number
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

/** FUN_00550140: the place's point, `across` to the right of the reference and `along` behind it. */
export function placePoint(ref: Unit, place: Place): [number, number] {
  const a = radians(ref.angle)
  const b = radians(ref.angle + 90)
  return [
    ref.x + Math.cos(b) * place.across - Math.cos(a) * place.along,
    ref.y + Math.sin(b) * place.across - Math.sin(a) * place.along,
  ]
}

/**
 * The behaviours of a patrol: `members[0]` is the corporal, the rest its soldiers in order.
 *
 * - **Corporal** (AcpSargento, FUN_00552740): in state 0 (FUN_00550f60) it stands until every
 *   soldier is within 2 of its starting place, or for 80 ticks, then walks the route with
 *   acPatrulla. Walking (FUN_0054cd70) it stops for the tick whenever a soldier of the first row
 *   is farther than `formX + formY` from its place, but only in the first 30 ticks of every 120
 *   (FUN_00549380).
 * - **Soldier** (AcpPatrullero → MSGA_ANDAR_FOLLOW → AcpAndar, FUN_00540150): with `d` the
 *   distance to its place, its speed is 2.5, plus `(d − 2)/5` beyond 2, at most 5. While `d` is
 *   more than that it walks to the place (MSGO_MOTOR_GOTO), running if the speed is above 2.8 and
 *   `d` at least 10. Otherwise, after 5 ticks there, it stops and turns towards where its
 *   reference faces, 5° a tick.
 *
 * ASSUMPTIONS: the counter of the corporal (`+0x18`) starts again when it sets off; the formation
 * is not rearranged when the corporal turns round (FUN_00549430, past 135°); NONSTOP and LOOKBACK
 * are not used.
 */
export function squadBehaviours(
  members: readonly string[],
  route: EntityRoute | undefined,
  formation: Formation,
): Behaviour[] {
  const state = { marching: false, ticks: 0 }
  const walk = route ? patrolRoute(route) : null
  const soldiers = members.slice(1)

  const placeOf = (world: World, i: number, initial: boolean) => {
    const place = formationPlace(i, members, formation, initial)
    const ref = world.unit(place.ref)
    return ref ? { ref, point: placePoint(ref, place) } : null
  }

  const corporal: Behaviour = {
    tick(u, world) {
      state.ticks++
      if (!state.marching) {
        u.held = true
        const gathered = soldiers.every((id, i) => {
          const s = world.unit(id)
          const p = placeOf(world, i, true)
          return !s || !p || Math.hypot(s.x - p.point[0], s.y - p.point[1]) < GATHERED
        })
        if (gathered || state.ticks > GATHER_TICKS) {
          state.marching = true
          state.ticks = 0
        }
        return
      }
      const front = Math.max(1, Math.min(formation.columns, soldiers.length))
      const lagging = soldiers.slice(0, front).some((id, i) => {
        const s = world.unit(id)
        const p = placeOf(world, i, false)
        if (!s || !p) return false
        const far = Math.hypot(s.x - p.point[0], s.y - p.point[1])
        return formation.formX + formation.formY < far && state.ticks < 30
      })
      if (state.ticks > 120) state.ticks = 0
      walk?.tick(u, world)
      if (lagging) u.held = true
    },
  }

  const soldier = (i: number): Behaviour => {
    let inPlace = 0
    return {
      tick(u, world) {
        const p = placeOf(world, i, !state.marching)
        if (!p) return
        const [px, py] = p.point
        const d = Math.hypot(px - u.x, py - u.y)
        let v = FOLLOW_SPEED
        if (d > 2) v = Math.min(2 * FOLLOW_SPEED, FOLLOW_SPEED + (d - 2) / 5)
        if (v < d) {
          const run = v > (d >= 10 ? 2.8 : 14)
          world.order({ type: 'moveTo', unit: u.id, x: px, y: py, run, speed: v, direct: true })
          inPlace = 0
          return
        }
        if (inPlace <= 5) {
          inPlace++
          return
        }
        if (u.path.length > 0) world.order({ type: 'stop', unit: u.id })
        const turn = wrap180(p.ref.angle - u.angle)
        const step = Math.abs(turn) < TURN_STEP ? turn : Math.sign(turn) * TURN_STEP
        u.angle = (((u.angle + step) % 360) + 360) % 360
        u.heading = u.angle
      },
    }
  }

  return [corporal, ...soldiers.map((_, i) => soldier(i))]
}
