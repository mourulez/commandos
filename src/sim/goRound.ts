// The soldiers' motor on an MSGO_MOTOR_GOTO (MotorAndante, its methods 16, 20, 30, 33 and 34)
// and its go-round: when the body touches a CHOQ volume (method 33, FUN_0044a2c0) or a barrel or
// a trap (method 34, FUN_0044a370), the motor goes round it, along a circle round its centre
// (FUN_00449270) or along the edge it touched (FUN_00448d40), and then on to its point
// (FUN_00448210). See docs/motor/obstaculos-choq.md.

import type { Point } from './nav/navMesh'
import { wrap180 } from './vehicle'

const DEG = 180 / Math.PI

/** The motor's go-round (`+0xb4` … `+0xd8`). */
export interface GoRound {
  /**
   * `+0xb4`: what it last went round, 1 an edge, 2 a circle; 0 once more than 11 ticks have gone
   * by since it last drove round one (`+0xf8`, FUN_00449ed0).
   */
  mode: 0 | 1 | 2
  /** Going round: state 3 with sub-state 4. Over, back to the GOTO (state 3, sub-state 1). */
  active: boolean
  /** `+0xf8`: the last tick it drove round. */
  tick: number
  /** A circle: its centre (`+0xc0`, `+0xc4`), the radius it goes round at (`+0xc8`). */
  cx: number
  cy: number
  rho: number
  /** A circle: the polar angle it leaves it at (`+0xcc`), and the way round (`+0xd0`). */
  exit: number
  side: 0 | 1
  /**
   * An edge: the line it walks along, a point (`+0xc0`, `+0xc4`) and a unit direction (`+0xc8`,
   * `+0xcc`); where along it it is over (`+0xd0`), the facing (`+0xd4`) and which end it heads
   * for (`+0xd8`: 1 from the record's first point to its second).
   */
  bx: number
  by: number
  tx: number
  ty: number
  end: number
  heading: number
  edgeSide: 0 | 1
}

/** MotorAndante's GOTO: the fields of the order and of the go-round. */
export interface GotoMotor {
  /** `+0x9c`: the order's point is still to be reached. */
  pending: boolean
  /** `+0xa0`: the order's point. Kept after the order is over (a new GOTO compares with it). */
  objective: Point
  /** `+0x60`: where it walks to; the objective, or a point the go-round put. */
  target: Point
  /** `+0x94`: the target is not the order's point; reaching it, the order fails. */
  intermediate: boolean
  /** `+0x98`: on reaching such a target it turns to nothing (0), to the point (1) or away (2). */
  facing: 0 | 1 | 2
  /**
   * The last point it reported reached (MSGA_MOTOR_PUNTOALCANZADO), until the next GOTO starts.
   * OURS: the message, kept for whoever asks (`World.arrivedAt`).
   */
  reached: Point | null
  round: GoRound
}

export function freshGotoMotor(x: number, y: number): GotoMotor {
  return {
    pending: false,
    objective: [x, y],
    target: [x, y],
    intermediate: false,
    facing: 0,
    reached: null,
    round: {
      mode: 0,
      active: false,
      tick: 0,
      cx: 0,
      cy: 0,
      rho: 0,
      exit: 0,
      side: 0,
      bx: 0,
      by: 0,
      tx: 0,
      ty: 0,
      end: 0,
      heading: 0,
      edgeSide: 0,
    },
  }
}

/** What the planners read of the body. */
export interface RoundBody {
  x: number
  y: number
  /** Facing, degrees. */
  angle: number
  radius: number
}

/** A step the motor asks for: displacement and turn (degrees, the whole of it). */
export interface RoundStep {
  dx: number
  dy: number
  turn: number
}

/**
 * The way round the last go-round took, if it is still remembered: 1 the same as an edge's from
 * its first point to its second, or a circle's side 1; 2 the other; 0 none.
 */
function preference(g: GoRound): 0 | 1 | 2 {
  if (g.mode === 1) return g.edgeSide === 1 ? 1 : 2
  if (g.mode === 2) return g.side === 1 ? 1 : 2
  return 0
}

/**
 * FUN_004470d0: the motor gives up its point: its target is where the body is, as an
 * intermediate one with no turn. It reaches it on its next GOTO tick and the order fails
 * (MSGA_MOTOR_DESTINOINALCANZABLE). The state does not change: going round, it goes on round.
 */
export function giveUpPoint(m: GotoMotor, body: RoundBody): void {
  m.target = [body.x, body.y]
  m.intermediate = true
  m.facing = 0
}

/**
 * FUN_00449270: go round the circle of radius `r` centred on (cx, cy) (a CHOQ cylinder, a barrel
 * or a trap; a polygon's vertex with `r` = 0). Going round the same centre it still remembers,
 * it gives up (`giveUpPoint`). Otherwise, at ρ = the body's radius + r + 2, it leaves the circle
 * where the line from the objective touches it: θ = acos(ρ/D) either side of the objective's
 * polar angle φ (90 with the objective on the centre; 0 with the objective inside the circle,
 * whose target then becomes `objective + (ρ/D)·(objective − centre)`, as the game computes it).
 * The way round: with `r` ≥ 2, the body is tried at `centre ± ρ·(cos φ, −sin φ)` (`fits`, the
 * game's FUN_00440270); if only the second fits, side 1, if the second does not, side 0. With
 * both, or with `r` < 2, the way remembered or else the side of the line centre–objective the body
 * is on (`cos φ·(y − cy) − sin φ·(x − cx) < 0`: side 0).
 */
export function planCircle(
  m: GotoMotor,
  body: RoundBody,
  cx: number,
  cy: number,
  r: number,
  fits: (x: number, y: number) => boolean,
): void {
  const g = m.round
  const pref = preference(g)
  if (g.mode === 2 && cx === g.cx && cy === g.cy) {
    giveUpPoint(m, body)
    return
  }
  g.mode = 2
  const rho = body.radius + r + 2
  g.cx = cx
  g.cy = cy
  g.rho = rho
  const [ox, oy] = m.objective
  const fx = ox - cx
  const fy = oy - cy
  let theta = 90
  const f2 = fx * fx + fy * fy
  if (f2 > 1e-6) {
    const k = rho / Math.sqrt(f2)
    if (k >= 1) {
      m.target = [k * fx + ox, k * fy + oy]
      theta = 0
    } else theta = Math.acos(k) * DEG
  }
  const phi = Math.atan2(fy, fx) * DEG
  const c = Math.cos(phi / DEG)
  const s = Math.sin(phi / DEG)
  const remembered = (): 0 | 1 =>
    pref !== 1 && (pref === 2 || c * (body.y - cy) - s * (body.x - cx) < 0) ? 0 : 1
  let side: 0 | 1
  if (r < 2) side = remembered()
  else {
    const one = fits(cx + rho * c, cy - rho * s)
    const two = fits(cx - rho * c, cy + rho * s)
    side = one && two ? remembered() : !two ? 0 : 1
  }
  g.side = side
  g.exit = side === 1 ? phi + theta : phi - theta
  g.active = true
}

/**
 * FUN_00448d40: go along the edge A–B of a polygon (the game's record: A its later vertex, B its
 * earlier one) whose normal `n` points out, towards the body. With the clearance c = the body's
 * radius + 2 and t = (n.y, −n.x), the direction from A to B, measured along t from A: the
 * objective (`s`), the body and B (`L`).
 * - An objective more than c out in front of the edge: nothing ('none').
 * - An objective in front of the edge (0 ≤ s ≤ L, less than c out): it walks along to s, towards
 *   B if the body is short of s, towards A if not (unless that goes against the way remembered),
 *   and its target is the point c in front of the objective's place on the edge, intermediate,
 *   turning to the objective on reaching it (FUN_00446ab0).
 * - Otherwise it walks along to past the end nearer the objective (L + c, or −c·1.000001; to s if
 *   that comes first and the objective is less than c behind the line), and its target is the
 *   objective again.
 * The line is c out from the edge, from A (towards B) or from B (towards A, the far end then
 * measured from B as `L − end`, as the game does); the facing is along it, or the body's own if
 * the far end is less than its radius from it. It goes along ('round') if it is 2.5 or more from
 * where the body is (measured from A, also towards A, as the game does) and the way does not go
 * against the one remembered; otherwise the GOTO stops (state 0, MSGA_MOTOR_CRISIS): 'stop'.
 */
export function planEdge(
  m: GotoMotor,
  body: RoundBody,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  nx: number,
  ny: number,
): 'none' | 'round' | 'stop' {
  const g = m.round
  const pref = preference(g)
  const clear = body.radius + 2
  const fx = m.objective[0] - ax
  const fy = m.objective[1] - ay
  const out = ny * fy + nx * fx
  if (clear < out) return 'none'
  let heading = Math.atan2(-nx, ny) * DEG
  let toB = pref !== 2
  g.mode = 1
  const tx = ny
  const ty = -nx
  const sObj = fx * tx + fy * ty
  const sMe = ty * (body.y - ay) + tx * (body.x - ax)
  const len = (bx - ax) * tx + (by - ay) * ty
  let end = sMe
  if (sObj < 0 || len < sObj || clear <= out) {
    if (len <= sObj) {
      end = len + clear
      if (sObj < len + clear && -clear < out) end = sObj
      toB = true
    }
    if (sObj <= 0) {
      end = -1.0000009536743164 * clear
      if (sObj > end && out > -clear) end = sObj
      toB = false
    }
    m.target = [m.objective[0], m.objective[1]]
  } else {
    if (sMe < sObj && pref !== 2) {
      toB = true
      end = sObj
    }
    if (sObj <= sMe && pref !== 1) {
      end = sObj
      toB = false
    }
    m.target = [clear * nx + sObj * tx + ax, clear * ny + ay + sObj * ty]
    m.intermediate = true
    m.facing = 1
  }
  const far = end
  if (toB) {
    g.edgeSide = 1
    g.bx = clear * nx + ax
    g.by = clear * ny + ay
    g.tx = tx
    g.ty = ty
    g.end = end
  } else {
    g.edgeSide = 0
    g.bx = clear * nx + bx
    g.by = clear * ny + by
    g.tx = -tx
    g.ty = -ty
    g.end = len - end
    heading += 180
  }
  g.heading = heading
  if (Math.abs(far - sMe) < body.radius) g.heading = body.angle
  const against = toB ? pref === 2 : pref === 1
  if (!against && Math.abs(g.end - sMe) >= 2.5) {
    g.active = true
    return 'round'
  }
  if (pref === 1) g.edgeSide = 1
  else if (pref === 2) g.edgeSide = 0
  return 'stop'
}

/**
 * FUN_00448210, one tick going round, at `speed` (half of it in water, which the caller gives):
 * - an edge: the point `speed` further along the line than the body's place on it, facing along
 *   it (`+0xd4`); once that place is past the end, the go-round is over (it still takes this
 *   step);
 * - a circle: the point of the circle `speed/ρ` round from the body's polar angle, one way or the
 *   other, facing along it (±90°); once that angle crosses the exit angle (and is within 90° of
 *   it), the go-round is over (it still takes this step).
 * Null if it remembers nothing to go round (it asks for nothing).
 */
export function driveRound(g: GoRound, body: RoundBody, speed: number): RoundStep | null {
  if (g.mode === 1) {
    let s = (body.y - g.by) * g.ty + (body.x - g.bx) * g.tx
    if (g.end < s) g.active = false
    s += speed
    return {
      dx: s * g.tx + g.bx - body.x,
      dy: g.by + s * g.ty - body.y,
      turn: wrap180(g.heading - body.angle),
    }
  }
  if (g.mode !== 2) return null
  const a = Math.atan2(body.y - g.cy, body.x - g.cx) * DEG
  const da = (speed / g.rho) * DEG
  const before = wrap180(a - g.exit)
  const next = g.side === 1 ? a - da : a + da
  const after = wrap180(next - g.exit)
  const crossed = g.side === 1 ? before > 0 && after < 0 : before < 0 && after > 0
  if (crossed && Math.abs(after) < 90) g.active = false
  const turn = wrap180((g.side === 1 ? -90 : 90) + next - body.angle)
  const rad = next / DEG
  return {
    dx: Math.cos(rad) * g.rho + g.cx - body.x,
    dy: Math.sin(rad) * g.rho + g.cy - body.y,
    turn,
  }
}
