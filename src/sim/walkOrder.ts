// How a patrol's corporal and soldiers walk off the route: straight to a point or behind another,
// along a route when the straight way is not free, and along one too when the motor fails. The
// game's AcpAndar (FUN_005419b0, its tick; FUN_00540ed0, its messages), with the part of its
// AcBuscador it needs: whether it is still walking. Pure, on its memory: the world carries it out
// (`WalkHost`). See docs/motor/obstaculos-choq.md, «Salidas de un atasco».

import type { Point3 } from './watch'
import type { Unit } from './world'
import { type MotorFailure, routeDone } from './world/walking/motor'

/** Its modes (`+0x40`). */
export const WALK_MODE = {
  still: 0,
  /** To a point, straight. */
  go: 1,
  /** Behind its reference, straight to its place. */
  follow: 2,
  /** To a point, along a route. */
  goRoute: 3,
  /** To the place it had when the route was found, along it. */
  followRoute: 4,
  /** The motor failed, or the route was left: looking for a route, every CRISIS_WAIT ticks. */
  crisis: 5,
} as const

/** Its speed before any order (FUN_0053f4b0). */
const FIRST_SPEED = 2.5
/** It goes to a point, and along a route, at this many times its speed (FUN_005409b0). */
const GO_FACTOR = 2
/** It runs (CORRE) faster than this (0x6f0254); a follower nearer than 10 to its place, than 14. */
const RUN_ABOVE = 2.8
const RUN_NEAR = 14
/** So near its point, it is there (FUN_005409b0). */
const THERE = 10
/** A route this many times as long as the straight way is too far (FUN_0053f250). */
const FAR_FACTOR = 10
/** Between two searches, in a crisis (FUN_00540ba0). */
const CRISIS_WAIT = 10
/** Following along a route, it looks every so many ticks whether the way is free (FUN_0053f960). */
const CHECK_TICKS = 64
/** It turns a soldier standing in place at most this much per tick (MSGO_MOTOR_SETDIR). */
const TURN_STEP = 5
/** Its copy of its reference's facing follows it at most this much per tick (FUN_0053efe0). */
const FOLLOW_TURN = 2
/** A soldier in file that overtook its place stands this many ticks more (FUN_00540150). */
const FILE_WAIT = 5

const radians = (deg: number) => (deg * Math.PI) / 180
/** Into [−180, 180). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180
const wrap360 = (deg: number) => ((deg % 360) + 360) % 360

/** A place in a formation: who it is measured from, and how far to the right and behind. */
export interface Place {
  ref: string
  across: number
  along: number
}

/** MSGA_ANDAR_FOLLOW's record (`+0x60` … `+0x70`). */
export interface Follow extends Place {
  /**
   * `+0x6c`: the facing the place is measured with. It starts as the reference's facing when the
   * order comes and then follows it, FOLLOW_TURN degrees a tick at most.
   */
  angle: number
  /** `+0x70`: in file behind another soldier (no offset across, not the corporal's). */
  file: boolean
}

/** What AcpAndar tells whoever gives it its orders. */
export type WalkNews = 'arrived' | 'crisis' | 'far' | 'lost'

/** What AcpAndar keeps between ticks. */
export interface WalkMemory {
  /** One of WALK_MODE. */
  mode: number
  /** `+0x5c`: the mode a crisis came from. */
  before: number
  /** `+0x24` = 1: MSGA_ANDAR_PAUSE, no ticks. */
  paused: boolean
  /** `+0x54`: it drives the motor itself, straight, and its failures are its own. */
  direct: boolean
  /** `+0x58`: in a crisis, a route has been found and it walks it. */
  searching: boolean
  /** `+0x18`: in a crisis, ticks to the next search; in file, ticks it still stands. */
  wait: number
  /** `+0x3c`: ticks following along a route. */
  checks: number
  /** `+0x30`: ticks at its place. */
  inPlace: number
  /** `+0x2c`: MSGA_ANDAR_SETVEL. */
  speed: number
  /** `+0x44`: where it goes; following, its place. */
  point: Point3
  /** The last order to follow; null before the first. */
  follow: Follow | null
  /**
   * Where the route AcBuscador walks goes (its `+0x28` = 2); null, it walks none. OURS: it is asked
   * here whether it is over, not told.
   */
  route: Point3 | null
  /**
   * MSGA_ANDAR_IRA_ALCANZADO, MSGA_ANDAR_CRISIS, MSGA_ANDAR_FARGOTO or MSGA_ANDAR_BADFOLLOW, until
   * who gives the orders takes it (`takeNews`). OURS: the messages, which the game hands over at once.
   */
  news: WalkNews | null
}

/** What AcpAndar asks of the world. */
export interface WalkHost {
  unit(id: string): Unit | undefined
  /** Whether the straight way to the point is free of walls and CHOQ volumes (FUN_005b3ab0). */
  clear(u: Unit, to: Point3): boolean
  /** MSGA_BUSCADOR_IRA: it sets out along a route to the point. How long it is; null, none. */
  search(u: Unit, to: Point3, speed: number, run: boolean): number | null
  /** MSGO_MOTOR_GOTO and MSGO_MOTOR_SETVEL. */
  goTo(u: Unit, to: Point3, speed: number, run: boolean): void
  /** MSGO_MOTOR_SETVEL: the speed it walks its route at. */
  pace(u: Unit, speed: number, run: boolean): void
  /** MSGO_MOTOR_PARAR: it stands. */
  stop(u: Unit): void
  /** It stands turning to `angle`. */
  face(u: Unit, angle: number): void
}

export const freshWalk = (): WalkMemory => ({
  mode: WALK_MODE.still,
  before: WALK_MODE.still,
  paused: false,
  direct: false,
  searching: false,
  wait: 0,
  checks: 0,
  inPlace: 0,
  speed: FIRST_SPEED,
  point: [0, 0, 0],
  follow: null,
  route: null,
  news: null,
})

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

/** Its message, once. */
export function takeNews(w: WalkMemory): WalkNews | null {
  const { news } = w
  w.news = null
  return news
}

// The orders.

/**
 * MSGA_ANDAR_IRA: to the point. Straight if `direct` or if the way is free; otherwise along a route,
 * and straight too if there is none. Nothing if it is already on its way there along one, or in a
 * crisis on its way there: it goes on trying.
 */
export function walkGo(w: WalkMemory, u: Unit, to: Point3, direct: boolean, host: WalkHost): void {
  const same = w.point.every((v, i) => v === to[i])
  if (same && w.mode === WALK_MODE.crisis && w.before === WALK_MODE.go) return
  if (same && w.mode === WALK_MODE.goRoute && !direct) return
  w.point = [...to]
  if (direct || host.clear(u, to)) {
    setMode(w, u, WALK_MODE.go, host)
    return
  }
  setMode(w, u, WALK_MODE.go, host)
  if (search(w, u, to, host)) enter(w, WALK_MODE.goRoute)
}

/** MSGA_ANDAR_FOLLOW, with MSGA_ANDAR_SETVEL behind it (FUN_00543dc0). */
export function walkFollow(
  w: WalkMemory,
  u: Unit,
  follow: Follow,
  speed: number,
  host: WalkHost,
): void {
  w.follow = follow
  decideFollow(w, u, host)
  w.speed = speed
}

/** MSGA_ANDAR_STOP. */
export function walkStop(w: WalkMemory, u: Unit, host: WalkHost): void {
  setMode(w, u, WALK_MODE.still, host)
  w.point = [0, 0, 0]
  // OURS: the motor stops now, not in its next tick.
  host.stop(u)
}

/** MSGA_ANDAR_PAUSE: it leaves the motor to others, and keeps its mode. */
export function walkPause(w: WalkMemory, u: Unit, host: WalkHost): void {
  w.paused = true
  stopRoute(w, u, host)
  w.point = [0, 0, 0]
}

/** MSGA_ANDAR_UNPAUSE. */
export function walkResume(w: WalkMemory): void {
  w.paused = false
}

/**
 * MSGA_MOTOR_CRISIS, with AcpAndar driving the motor: a crisis. MSGA_MOTOR_DESTINOINALCANZABLE it
 * does not listen to: it gives the motor its point again in its next tick.
 */
export function walkFailed(w: WalkMemory, failure: MotorFailure): void {
  if (failure !== 'crisis' || !w.direct) return
  if (w.mode !== WALK_MODE.crisis) {
    w.before = w.mode
    enter(w, WALK_MODE.crisis)
  }
  w.direct = false
}

/**
 * Another soldier takes AcpAndar over, with its memory: the route it was on starts from where he is
 * (FUN_004e87e0, MSGA_TRANSMIGRATE).
 */
export function walkInherited(w: WalkMemory, heir: Unit, host: WalkHost): void {
  host.stop(heir)
  if (!w.route) return
  const speed = GO_FACTOR * w.speed
  // With none, the route is over where he is: not there, a crisis (`tickWalk`).
  host.search(heir, w.route, speed, speed > RUN_ABOVE)
}

// The tick.

/** FUN_005419b0, and before it AcBuscador's (FUN_004e85d0): the route it was on may be over. */
export function tickWalk(w: WalkMemory, u: Unit, host: WalkHost): void {
  if (w.paused) return
  if (w.route && !onRoute(u)) {
    const [x, y] = w.route
    w.route = null
    if (routeDone(u, x, y)) arrive(w, u, host)
    else leftRoute(w)
  }
  switch (w.mode) {
    case WALK_MODE.go:
      goStraight(w, u, host)
      break
    case WALK_MODE.follow:
      followStraight(w, u, host)
      break
    case WALK_MODE.followRoute:
      checkFollow(w, u, host)
      pace(w, u, host)
      break
    case WALK_MODE.goRoute:
      pace(w, u, host)
      break
    case WALK_MODE.crisis:
      tickCrisis(w, u, host)
      break
    default:
      // FUN_00540070: MSGO_MOTOR_PARAR.
      if (u.path.length > 0) host.stop(u)
  }
}

/** The route follower still has it on a route: no order of the motor has taken its place. */
const onRoute = (u: Unit) => u.path.length > 0 && u.route !== null

function pace(w: WalkMemory, u: Unit, host: WalkHost): void {
  const speed = GO_FACTOR * w.speed
  if (w.route) host.pace(u, speed, speed > RUN_ABOVE)
}

/** The fields every change of mode clears. */
function enter(w: WalkMemory, mode: number): void {
  w.mode = mode
  w.searching = false
  w.direct = mode === WALK_MODE.go || mode === WALK_MODE.follow
  w.wait = 0
}

/** MSGA_BUSCADOR_STOP. */
function stopRoute(w: WalkMemory, u: Unit, host: WalkHost): void {
  if (!w.route) return
  w.route = null
  if (onRoute(u)) host.stop(u)
}

/** FUN_0053edb0: another mode, off the route it was on; nothing if it is in it. */
function setMode(w: WalkMemory, u: Unit, mode: number, host: WalkHost): void {
  if (w.mode === mode) return
  stopRoute(w, u, host)
  enter(w, mode)
}

/** FUN_0053f250: a route to the point. MSGA_ANDAR_FARGOTO if it is a long way round. */
function search(w: WalkMemory, u: Unit, to: Point3, host: WalkHost): boolean {
  const speed = GO_FACTOR * w.speed
  const straight = Math.hypot(to[0] - u.x, to[1] - u.y)
  const length = host.search(u, to, speed, speed > RUN_ABOVE)
  w.route = length === null ? null : [...to]
  if (length === null) return false
  if (length > FAR_FACTOR * straight) w.news = 'far'
  return true
}

/** FUN_005409b0. */
function goStraight(w: WalkMemory, u: Unit, host: WalkHost): void {
  const [x, y] = w.point
  if ((x - u.x) ** 2 + (y - u.y) ** 2 < THERE * THERE) {
    arrive(w, u, host)
    return
  }
  const speed = GO_FACTOR * w.speed
  host.goTo(u, w.point, speed, speed > RUN_ABOVE)
}

/**
 * FUN_005407d0: at its point or at the end of its route. Going to a point, that is all; behind its
 * reference, how to follow it from here; a route out of a crisis, back to going straight.
 */
function arrive(w: WalkMemory, u: Unit, host: WalkHost): void {
  const mode = w.mode === WALK_MODE.crisis ? w.before : w.mode
  if (mode === WALK_MODE.followRoute) decideFollow(w, u, host)
  else if (w.mode === WALK_MODE.crisis && mode !== WALK_MODE.goRoute) setMode(w, u, mode, host)
  else if (mode === WALK_MODE.go || mode === WALK_MODE.goRoute) {
    setMode(w, u, WALK_MODE.still, host)
    w.news = 'arrived'
  }
}

/** MSGA_BUSCADOR_CRISIS_POR_SABOTAJE_EN_SECTOR: its route was left on the way. */
function leftRoute(w: WalkMemory): void {
  w.searching = false
  if (w.mode === WALK_MODE.crisis) {
    // It waits for its next search.
    w.direct = true
    return
  }
  w.before = w.mode
  enter(w, WALK_MODE.crisis)
}

/** FUN_0053efe0: its place now, from its copy of its reference's facing. */
function findPlace(w: WalkMemory, host: WalkHost): Unit | null {
  const f = w.follow
  const ref = f && host.unit(f.ref)
  if (!f || !ref) return null
  f.angle = chaseFacing(f.angle, ref.angle)
  const [x, y] = placePoint(ref, f, f.angle)
  w.point = [x, y, ref.z]
  return ref
}

/**
 * FUN_0053fa50: how to follow. Straight if the way to its place is free; otherwise along a route to
 * it, or to its reference, and with neither, a crisis (MSGA_ANDAR_BADFOLLOW: the patrols do not
 * listen to it; a detained commando gets free, world/custody.ts).
 */
function decideFollow(w: WalkMemory, u: Unit, host: WalkHost): void {
  const ref = findPlace(w, host)
  if (!ref) return
  const free = host.clear(u, w.point)
  setMode(w, u, WALK_MODE.follow, host)
  if (free) return
  if (search(w, u, w.point, host) || search(w, u, [ref.x, ref.y, ref.z], host)) {
    enter(w, WALK_MODE.followRoute)
    return
  }
  w.before = WALK_MODE.follow
  enter(w, WALK_MODE.crisis)
  w.news = 'lost'
}

/** FUN_0053f960: every CHECK_TICKS, straight on if the way to its place is free now. */
function checkFollow(w: WalkMemory, u: Unit, host: WalkHost): void {
  w.checks++
  if (w.checks % CHECK_TICKS !== 0 || !findPlace(w, host)) return
  if (host.clear(u, w.point)) setMode(w, u, WALK_MODE.follow, host)
}

/**
 * FUN_00540150: to its place. With `d` the distance to it, its speed is the order's, plus
 * `(d − 2)/5` beyond 2; while that is less than `d` it walks there at that speed, twice the order's
 * at most. Otherwise, after 5 ticks there, it stops and turns towards its copy of the facing. In
 * file, it stands instead, and 5 ticks more, while its place lies more than 90° away from where its
 * reference faces or it is nearer its reference than both its place and `along`.
 */
function followStraight(w: WalkMemory, u: Unit, host: WalkHost): void {
  const ref = findPlace(w, host)
  const f = w.follow
  if (!ref || !f) return
  const [px, py] = w.point
  const d = Math.hypot(px - u.x, py - u.y)
  if (f.file) {
    const toPlace = (Math.atan2(py - u.y, px - u.x) * 180) / Math.PI
    const off = wrap180(toPlace - ref.angle)
    const dr = Math.hypot(ref.x - u.x, ref.y - u.y)
    const ahead = off > 90 || off < -90 || (dr < d && dr < f.along)
    // In a crisis the wait is the crisis's.
    const inCrisis = w.mode === WALK_MODE.crisis
    if (ahead || (w.wait !== 0 && !inCrisis)) {
      if (!inCrisis) w.wait = ahead ? FILE_WAIT : w.wait - 1
      if (u.path.length > 0) host.stop(u)
      return
    }
  }
  let v = w.speed
  if (d > 2) v += (d - 2) / 5
  if (v < d) {
    v = Math.min(v, GO_FACTOR * w.speed)
    host.goTo(u, w.point, v, v > (d >= 10 ? RUN_ABOVE : RUN_NEAR))
    w.inPlace = 0
    return
  }
  if (w.inPlace <= 5) {
    w.inPlace++
    return
  }
  if (u.path.length > 0) host.stop(u)
  const turn = wrap180(f.angle - u.angle)
  const step = Math.abs(turn) < TURN_STEP ? turn : Math.sign(turn) * TURN_STEP
  u.angle = wrap360(u.angle + step)
  u.heading = u.angle
}

/**
 * FUN_00540ba0: a crisis. Every CRISIS_WAIT ticks it looks for a route to its point (its place now,
 * if it was following) and walks it. With none, straight again if the way is free; otherwise it
 * says so (MSGA_ANDAR_CRISIS) and goes on trying, for ever. Between searches it does nothing, but
 * one tick straight after a new failure of the motor.
 */
function tickCrisis(w: WalkMemory, u: Unit, host: WalkHost): void {
  const following = w.before === WALK_MODE.follow || w.before === WALK_MODE.followRoute
  if (w.wait !== 0) {
    w.wait--
    if (w.wait === 0 || w.direct || w.searching) return
    if (following) followStraight(w, u, host)
    else goStraight(w, u, host)
    w.direct = true
    return
  }
  const [x, y, z] = w.point
  if (following) findPlace(w, host)
  const samePlace = following && w.point[0] === x && w.point[1] === y && w.point[2] === z
  w.wait = CRISIS_WAIT
  if (w.searching) {
    w.direct = false
    return
  }
  w.searching = search(w, u, w.point, host)
  w.direct = !w.searching
  if (w.searching) return
  if (host.clear(u, w.point)) {
    setMode(w, u, w.before, host)
    w.direct = true
    return
  }
  w.news = 'crisis'
  if (samePlace && w.follow) host.face(u, w.follow.angle)
}
