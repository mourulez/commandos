// Climbing walls and ladders (AuEscalar, with `.ESCALAMUROS SI` for the walls, and the
// MotorAliado's climbing mode): which edges of the SEC can be climbed, the faces of the walls a tap
// finds, where the commando goes to climb, and the motor's phases. See docs/motor/escalar.md.

import { MAX_TURN_PER_TICK } from './constants'
import {
  inwardNormal,
  locate,
  sectorZ,
  sectorsUnder,
  STEP_DOWN,
  STEP_UP,
  walkerWall,
  type NavMesh,
  type Point,
} from './nav/navMesh'

/** The SEC flag of a climbable wall's sector (cleared by the loader once its edges are marked). */
export const CLIMBABLE_WALL = 64
/** SEC flag 4: a sector nobody steps on. */
const NOT_WALKABLE = 4

/**
 * The SEC loader (FUN_006157b0) marks an edge of a climbable wall's sector, and its twin in the
 * neighbour, when the two sides' heights at its midpoint are more than this apart (0x6ded98).
 */
const WALL_RISE = 8

/** A face whose top is not higher than its bottom (a wall's rim) is this tall (FUN_00570090). */
const RIM_HEIGHT = 20

/** FUN_00428870: the commando walks to this far from the edge, into the side it climbs from. */
export const CLIMB_FOOT = 5

/** AuEscalar's state 3: it turns to the wall for at most this many ticks more (`+0x16c`). */
export const CLIMB_TURN_TICKS = 5

/**
 * FUN_00445210: the body's height the motor keeps while climbing (`+0x124` and `+0x128`, the
 * float 40): it shrinks while it gets over the top and grows again as it stands up.
 */
export const CLIMB_BODY = 40

/**
 * The motor's step limits (MotorAliado `+0x134` and `+0x130`, 15 and 20, the same as the walker's
 * STEP_UP and STEP_DOWN): a wall is only climbed up if it rises more than the first, and down if
 * it drops more than the second (FUN_00445830, FUN_00445800).
 */
export const CLIMB_UP_MIN = STEP_UP
export const CLIMB_DOWN_MIN = STEP_DOWN

/** An edge of a sector, as the game keeps it: its ends, its normal into the sector, its line. */
export interface ClimbEdge {
  sector: number
  edge: number
  /** The sector behind it (`edge[6]`). */
  neighbour: number
  p: Point
  q: Point
  /** Unit normal into `sector` (`edge[2]`, `edge[3]`). */
  nx: number
  ny: number
  /** `n·x + c` is how far a point lies inside `sector` from the edge's line (`edge[4]`). */
  c: number
}

export function climbEdge(mesh: NavMesh, sector: number, edge: number): ClimbEdge {
  const s = mesh.sectors[sector]!
  const p = s.points[edge]!
  const q = s.points[(edge + 1) % s.points.length]!
  const [nx, ny] = inwardNormal(s, edge)
  return { sector, edge, neighbour: s.neighbours[edge]!, p, q, nx, ny, c: -(nx * p[0] + ny * p[1]) }
}

const key = (sector: number, edge: number) => `${sector}:${edge}`

/** The edge of `sector` whose neighbour is `other` (the game's search by neighbour), or -1. */
export function twinEdge(mesh: NavMesh, sector: number, other: number): number {
  return mesh.sectors[sector]?.neighbours.indexOf(other) ?? -1
}

/**
 * The climbable edges (the edge's bit 1, `edge+0x14`), as the SEC loader marks them
 * (FUN_006157b0): for every sector with flag 64, every edge into a neighbour that can be stepped
 * on (no flag 4) whose height at the edge's midpoint differs by more than WALL_RISE, and its twin
 * in the neighbour. Keys `sector:edge`.
 */
export function climbableEdges(mesh: NavMesh): Set<string> {
  const out = new Set<string>()
  for (const s of mesh.sectors) {
    if ((s.flags & CLIMBABLE_WALL) === 0) continue
    s.neighbours.forEach((to, e) => {
      const n = mesh.sectors[to]
      if (!n || (n.flags & NOT_WALKABLE) !== 0) return
      const p = s.points[e]!
      const q = s.points[(e + 1) % s.points.length]!
      const mx = (p[0] + q[0]) * 0.5
      const my = (p[1] + q[1]) * 0.5
      if (Math.abs(sectorZ(n, mx, my) - sectorZ(s, mx, my)) <= WALL_RISE) return
      const twin = twinEdge(mesh, to, s.index)
      if (twin < 0) return
      out.add(key(s.index, e))
      out.add(key(to, twin))
    })
  }
  return out
}

export const isClimbable = (edges: ReadonlySet<string>, sector: number, edge: number) =>
  edges.has(key(sector, edge))

/**
 * A wall's face the interface looks for a tap in (FUN_00570500 → FUN_00570090): the face of a
 * climbable edge over its sector, a parallelogram on the screen. The game keeps it in map pixels,
 * truncated: `x0 < x ≤ x1` and `c0 < y − slope·x ≤ c1`.
 */
export interface WallFace {
  sector: number
  edge: number
  x0: number
  x1: number
  slope: number
  c0: number
  c1: number
  /** The edge's first vertex and its slope in the world (dy/dx), to put the tap on its line. */
  px: number
  py: number
  k: number
  /** How tall the face is: the neighbour above the sector at the first vertex, or RIM_HEIGHT. */
  height: number
}

/** atan2 in degrees, in [0, 360) (FUN_0041efc0). */
const degrees = (dy: number, dx: number) =>
  ((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360

/**
 * The faces a tap can find (FUN_00570500): every climbable edge whose direction, truncated to
 * whole degrees, is 1° to 179° (the ones the camera sees), with a neighbour, and longer than 1 in
 * x. `project` takes a world point to map pixels (FUN_0051f4e0). ASSUMPTION: the face's corners
 * are its ends on its sector's plane and `height` above them (the projections are inlined).
 */
export function wallFaces(
  mesh: NavMesh,
  edges: ReadonlySet<string>,
  project: (x: number, y: number, z: number) => readonly [number, number],
): WallFace[] {
  const faces: WallFace[] = []
  for (const s of mesh.sectors) {
    s.neighbours.forEach((to, e) => {
      if (!edges.has(key(s.index, e)) || to < 0) return
      const p = s.points[e]!
      const q = s.points[(e + 1) % s.points.length]!
      const angle = Math.trunc(degrees(q[1] - p[1], q[0] - p[0]))
      if (angle < 1 || angle > 179) return
      const dx = q[0] - p[0]
      if (!(Math.abs(dx) > 1)) return
      const n = mesh.sectors[to]!
      const zp = sectorZ(s, p[0], p[1])
      const zq = sectorZ(s, q[0], q[1])
      let height = sectorZ(n, p[0], p[1]) - zp
      if (height <= 0) height = RIM_HEIGHT
      const [ax, ay] = project(p[0], p[1], zp).map(Math.trunc) as [number, number]
      const [bx, by] = project(q[0], q[1], zq).map(Math.trunc) as [number, number]
      const [tx, ty] = project(p[0], p[1], zp + height).map(Math.trunc) as [number, number]
      if (bx === ax) return
      const slope = (by - ay) / (bx - ax)
      const bottom = ay - ax * slope
      const top = ty - slope * tx
      faces.push({
        sector: s.index,
        edge: e,
        x0: Math.min(ax, bx),
        x1: Math.max(ax, bx),
        slope,
        c0: Math.min(bottom, top),
        c1: Math.max(bottom, top),
        px: p[0],
        py: p[1],
        k: (q[1] - p[1]) / dx,
        height,
      })
    })
  }
  return faces
}

/**
 * The world point a tap at map pixel (mx, my) finds on a face (FUN_005703d0), or null: the point
 * of the edge's line at x = mx (map x is world x), half the face's height above its sector.
 */
export function faceHit(
  mesh: NavMesh,
  face: WallFace,
  mx: number,
  my: number,
): [number, number, number] | null {
  if (!(mx > face.x0 && mx <= face.x1)) return null
  const c = my - mx * face.slope
  if (!(c > face.c0 && c <= face.c1)) return null
  const y = (mx - face.px) * face.k + face.py
  return [mx, y, face.height * 0.5 + sectorZ(mesh.sectors[face.sector]!, mx, y)]
}

/** Where AuEscalar walks to before climbing, and the edge it climbs (FUN_00428870). */
export interface ClimbFoot {
  edge: ClimbEdge
  point: Point
  sector: number
  z: number
}

/**
 * MSGA_ESCALAMURO (FUN_00428870), the tap on a face at `point`: of the face's edge and its twin,
 * the lower side's, unless the commando stands above the middle of the two heights (it is on top),
 * then the higher side's. It walks to CLIMB_FOOT into that side from the point. OURS: the game
 * also keeps the lower side's edge when FUN_00594760 (not read) answers 0xc and the commando is
 * on the lower side's half-plane; here only the height counts. Null if the edge has no twin.
 */
export function climbFoot(
  mesh: NavMesh,
  face: Pick<WallFace, 'sector' | 'edge'>,
  point: readonly [number, number, number],
  z: number,
): ClimbFoot | null {
  const s = mesh.sectors[face.sector]!
  const other = s.neighbours[face.edge]!
  const twin = twinEdge(mesh, other, face.sector)
  if (other < 0 || twin < 0) return null
  const [x, y] = point
  const zs = sectorZ(s, x, y)
  const zo = sectorZ(mesh.sectors[other]!, x, y)
  let low = climbEdge(mesh, face.sector, face.edge)
  let high = climbEdge(mesh, other, twin)
  if (zo < zs) [low, high] = [high, low]
  const middle = (Math.min(zs, zo) + Math.max(zs, zo)) * 0.5
  const edge = middle < z ? high : low
  const fx = x + edge.nx * CLIMB_FOOT
  const fy = y + edge.ny * CLIMB_FOOT
  const found = locate(mesh, fx, fy, sectorZ(mesh.sectors[edge.sector]!, fx, fy))
  const sector = found >= 0 ? found : edge.sector
  return { edge, point: [fx, fy], sector, z: sectorZ(mesh.sectors[sector]!, fx, fy) }
}

/** The facing towards the edge from its side: against its normal (AuEscalar's state 2). */
export const faceWall = (edge: ClimbEdge) => degrees(-edge.ny, -edge.nx)

/**
 * MSGO_MOTOR_SETTREPAR's direction (FUN_00428ce0): up if the other side, where the commando's
 * point meets the edge's line, is not lower than the commando.
 */
export function climbsUp(mesh: NavMesh, edge: ClimbEdge, x: number, y: number, z: number): boolean {
  const t = (x - edge.p[0]) * edge.ny - (y - edge.p[1]) * edge.nx
  const ox = edge.p[0] + t * edge.ny
  const oy = edge.p[1] - edge.nx * t
  return sectorZ(mesh.sectors[edge.neighbour]!, ox, oy) - z >= 0
}

/**
 * The motor's phases while it climbs (MotorAliado mode 4, `+0x94`):
 * - up: 6 turning to the wall, 7 and 8 going up, 9 standing up on top;
 * - down: 10 backing to the edge and turning its back to the drop, 11 and 12 going down.
 */
export type ClimbPhase = 6 | 7 | 8 | 9 | 10 | 11 | 12

/** The motor's climbing (MotorAliado `+0x104`…`+0x128`). */
export interface ClimbMotor {
  phase: ClimbPhase
  /** The edge it climbs (`+0x120`), on the side it started from. */
  edge: ClimbEdge
  /** Where it ends (`+0x104`): over the edge, at the other side's height. */
  to: [number, number, number]
  /** Where it started (`+0x110`). */
  from: [number, number, number]
  /** The facing it climbs with (`+0x11c`): to the wall going up, away from the drop going down. */
  angle: number
  /** The body's height (`+0x128`), CLIMB_BODY when it stands. */
  body: number
}

/** The body the motor moves (the commando's). */
export interface ClimbBody {
  x: number
  y: number
  z: number
  angle: number
  radius: number
  sector: number
}

/**
 * The ground a body of `radius` would stand on at (x, y), between `lo` and `hi` (FUN_00436850):
 * the lowest and highest heights of the sectors under it there, or null if none is in range.
 */
function groundUnder(
  mesh: NavMesh,
  x: number,
  y: number,
  radius: number,
  lo: number,
  hi: number,
): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const i of sectorsUnder(mesh, x, y, radius)) {
    const z = sectorZ(mesh.sectors[i]!, x, y)
    if (z < lo || z > hi) continue
    min = Math.min(min, z)
    max = Math.max(max, z)
  }
  return min <= max ? { min, max } : null
}

/**
 * MSGO_MOTOR_SETTREPAR on a motor that is not climbing (FUN_00445210, through FUN_00445830 up and
 * FUN_00445800 down): the climb starts if
 * - the edge is climbable (not asked on a ladder's: FUN_00428f50 sends MSGO_MOTOR_SETTREPAR with
 *   its flag, `[esp+0x3c]` of FUN_00445210) and the other side can be stepped on;
 * - the commando faces the edge (its facing against the edge's normal);
 * - where its point meets the edge (clamped to its ends) the other side is more than CLIMB_UP_MIN
 *   higher (up), or more than CLIMB_DOWN_MIN lower (down);
 * - at the end point, its radius + 0.25 over the edge, the ground under the body is flat and on
 *   the other side's level (FUN_00436850), and the body fits there (FUN_00440270; here, no wall
 *   stops it, `walkerWall`).
 * Then it turns (6) or backs up (10). Null otherwise.
 */
export function startClimb(
  mesh: NavMesh,
  edges: ReadonlySet<string>,
  edge: ClimbEdge,
  up: boolean,
  body: ClimbBody,
  ladder = false,
): ClimbMotor | null {
  const other = mesh.sectors[edge.neighbour]
  if (!other || (other.flags & NOT_WALKABLE) !== 0) return null
  if (!ladder && !isClimbable(edges, edge.sector, edge.edge)) return null
  const a = (body.angle * Math.PI) / 180
  if (!(-edge.nx * Math.cos(a) - Math.sin(a) * edge.ny >= 0)) return null
  const [px, py] = edge.p
  const dx = edge.q[0] - px
  const dy = edge.q[1] - py
  let t = ((body.y - py) * dy + (body.x - px) * dx) / (dx * dx + dy * dy)
  t = Math.min(1, Math.max(0, t))
  const ex = dx * t + px
  const ey = dy * t + py
  const own = sectorZ(mesh.sectors[edge.sector]!, ex, ey)
  const far = sectorZ(other, ex, ey)
  if (!((up ? far - own : own - far) > (up ? CLIMB_UP_MIN : CLIMB_DOWN_MIN))) return null
  const out = body.radius + 0.25
  const to: [number, number, number] = [ex - edge.nx * out, ey - edge.ny * out, far]
  const normal = degrees(edge.ny, edge.nx)
  const angle = up ? (normal + 180) % 360 : normal
  const ground = up
    ? groundUnder(mesh, to[0], to[1], body.radius, own, 10000)
    : groundUnder(mesh, to[0], to[1], body.radius, -10000, own)
  if (!ground || Math.abs(ground.max - ground.min) > 0.001) return null
  if (up ? !(ground.min > own + CLIMB_UP_MIN) : !(ground.max <= own - CLIMB_DOWN_MIN)) return null
  const there = locate(mesh, to[0], to[1], far)
  if (there < 0 || walkerWall(mesh, to[0], to[1], far, body.radius, there, there)) return null
  return {
    phase: up ? 6 : 10,
    edge,
    to,
    from: [body.x, body.y, body.z],
    angle,
    body: CLIMB_BODY,
  }
}

/** Into [−180, 180) (FUN_00441070). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** A turn of the walker's simulator: clamped to MAX_TURN_PER_TICK (SimPeaton method 16). */
function turn(body: ClimbBody, delta: number): void {
  const step = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, delta))
  body.angle = (((body.angle + step) % 360) + 360) % 360
}

/**
 * One tick of the motor climbing (FUN_00443400), by its phase. The walker's simulator moves it in
 * 6, 9 and 10; the climber's (SimEscalador, which only lifts it) in the others (FUN_004421c0):
 * - 6: turns to `angle`; facing it (< 0.001°), 7.
 * - 7: up 2 a tick while its top (z + body) is less than 15 over the end's height; then up to
 *   there, and 8.
 * - 8: up 4 a tick, the body 4 shorter each tick; once at the end's height, back to it, and 9.
 * - 9: the body 8 taller each tick; at its full height it steps onto the end point (2 above it,
 *   on the ground) and the climb is over.
 * - 10: the body 8 shorter each tick; while it is taller than 15, it backs 1 a tick towards the
 *   edge, turning to `angle`; then, with the body at 15, once its centre is nearer the edge's line
 *   than its radius + 0.1, it steps over to the end point's x and y (keeping its height) and,
 *   facing `angle`, 11.
 * - 11: down 4 a tick, the body 4 taller (up to its full height), until it is 15 below where it
 *   started; then 12.
 * - 12: down 3 a tick; at the end's height, back to it, and the climb is over.
 * Returns whether the climb is over.
 */
export function stepClimb(m: ClimbMotor, body: ClimbBody): boolean {
  const [tx, ty, tz] = m.to
  switch (m.phase) {
    case 6: {
      const delta = wrap180(m.angle - body.angle)
      turn(body, delta)
      if (Math.abs(delta) < 0.001) m.phase = 7
      return false
    }
    case 7: {
      const over = body.z + m.body - tz
      if (over < 15) body.z += 2
      else {
        body.z += tz + 15 - m.body - body.z
        m.phase = 8
      }
      return false
    }
    case 8: {
      m.body -= 4
      if (body.z < tz) body.z += 4
      else {
        body.z = tz
        m.phase = 9
      }
      return false
    }
    case 9: {
      if (m.body >= CLIMB_BODY) return false
      m.body += 8
      if (m.body < CLIMB_BODY) return false
      m.body = CLIMB_BODY
      body.x = tx
      body.y = ty
      body.z = tz + 2
      return true
    }
    case 10: {
      m.body -= 8
      const delta = wrap180(m.angle - body.angle)
      if (m.body > 15) {
        body.x -= m.edge.nx
        body.y -= m.edge.ny
        turn(body, delta)
        return false
      }
      m.body = 15
      const inside = m.edge.nx * body.x + m.edge.ny * body.y + m.edge.c
      if (inside < body.radius + 0.1) {
        body.x = tx
        body.y = ty
        turn(body, delta)
        if (Math.abs(delta) < 0.001) m.phase = 11
      } else {
        body.x -= m.edge.nx
        body.y -= m.edge.ny
        turn(body, delta)
      }
      return false
    }
    case 11: {
      let next = false
      if (m.from[2] - 15 < body.z) {
        if (m.body < CLIMB_BODY) m.body += 4
      } else {
        m.body = CLIMB_BODY
        next = true
      }
      body.z -= 4
      if (next) m.phase = 12
      return false
    }
    case 12: {
      if (tz < body.z) {
        body.z -= 3
        return false
      }
      body.z = tz
      return true
    }
  }
}

/** The sector the body ends up on: the one under the end point, at its height. */
export function landing(mesh: NavMesh, m: ClimbMotor): number {
  return locate(mesh, m.to[0], m.to[1], m.to[2])
}

/**
 * MSGO_MOTOR_SETTREPAR on a motor that is climbing (FUN_004462e0), as AuEscalar sends it when the
 * map is tapped (FUN_00429110): up or down from where it is. Up: backing to the edge (10) it
 * stands again (9); going down, it goes back up (11 → 8; from 12, to 7 if it is still lower than
 * 25 under where it started, else to 8). Down: turning to the wall (6), the climb is called off;
 * going up, it goes back down (7 → 12; from 8, to 11 if it is higher than 15 under the end, else
 * 12); standing up (9), it backs to the edge again (10). When it turns back, the start and the end
 * swap. Returns 'over' when the climb is called off, 'turned' when it turns back, and null when
 * nothing changes (the direction it already goes).
 */
export function turnClimb(m: ClimbMotor, up: boolean, z: number): 'over' | 'turned' | null {
  if (up) {
    if (m.phase === 10) m.phase = 9
    else if (m.phase === 11) m.phase = 8
    else if (m.phase === 12) m.phase = z < m.from[2] - 15 + CLIMB_BODY ? 7 : 8
    else return null
  } else {
    if (m.phase === 6) return 'over'
    if (m.phase === 8) m.phase = m.to[2] - 15 < z ? 11 : 12
    else if (m.phase === 7) m.phase = 12
    else if (m.phase === 9) m.phase = 10
    else return null
  }
  ;[m.from, m.to] = [m.to, m.from]
  return 'turned'
}
