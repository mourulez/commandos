// The rope ladders (acEscala, ClassAcEscala, docs/motor/escalar.md §9): where the game puts one on
// its wall from its `.PUNTOALTO` and `.PUNTOBAJO`, its states (rolled up, unrolled), the points a
// commando goes to to use it from either side, and what a touch on it does. Pure: the world owns
// the ladders and the commandos that climb them.

import { climbEdge, twinEdge, type ClimbEdge } from './climb'
import { exitEdge, locate, sectorZ, type NavMesh, type Point } from './nav/navMesh'

/**
 * FUN_00527070, the callback of the segment walk from `.PUNTOALTO` to `.PUNTOBAJO`: the first
 * edge where the sector it leaves is more than this above the one it goes into (`0x6ddeb0`) is
 * the ladder's wall.
 */
export const LADDER_DROP = 10

/** FUN_00527450: the ladder stands this far out from the wall's line, on the lower side. */
const LADDER_OFF_WALL = 0.1

/** FUN_00527450: its body's radius (`bicho+0x54`), and its height is this times the wall's. */
export const LADDER_RADIUS = 5
export const LADDER_HEIGHT_SCALE = 1.2

/**
 * FUN_00527450 → FUN_00558d40 → FUN_00582030: its graphic's volume for the draw order
 * (`graph+0x4c`) is that height and this radius, thinner than its body.
 */
export const LADDER_DRAW_RADIUS = 2

/** FUN_00428f50: AuEscalar puts the commando this beyond its radius from the wall's line. */
export const LADDER_STANCE = 0.1

/**
 * The states of acEscala (`+0x4c`): 0 unrolling (counted, unused: FUN_00527170 sets 2 at once),
 * 2 unrolled (it can be climbed), 3 rolling up, 4 rolled up, 5 not on a wall (no crossing found).
 */
export const LADDER = { unrolling: 0, unrolled: 2, rollingUp: 3, rolled: 4, none: 5 } as const
export type LadderState = (typeof LADDER)[keyof typeof LADDER]

/** ESC-01.ANM: the ladder's one sequence, sliding down the wall over its 25 frames. */
export const LADDER_SEQUENCE = 'ESCALERA'

/** The params of a ladder's acEscala in the MIS (FUN_00527710). */
export interface LadderParams {
  /** `.PUNTOALTO`, `.PUNTOBAJO`: a point on top of the wall and one at its foot. */
  high: readonly [number, number, number]
  low: readonly [number, number, number]
  /** `.DESENRROLLADA`: it starts unrolled. */
  unrolled: boolean
  /** `.PORTATIL` (`+0x38`): it can be picked up. Default no. */
  portable: boolean
  /** `.BAJA` (`+0x3c`): it is unrolled from above (1, the default) or from below (0). */
  fromAbove: boolean
}

/** Where the ladder is, once FUN_00527450 has found its wall. */
export interface LadderWall {
  /** The edge of the higher side (`+0x34`) and its twin in the lower side (`+0x30`). */
  high: ClimbEdge
  low: ClimbEdge
  /** The wall's height (`+0x40`): the drop at the crossing, truncated. */
  height: number
  /** The ladder's point: `.PUNTOALTO` on the wall's line, 0.1 out on the lower side, at its foot. */
  x: number
  y: number
  z: number
  /** The lower side's sector's height at its centroid (`[+0x2c]+0x10`), which its middle is from. */
  base: number
}

/**
 * MSGA_ESCALA_SET_ESCALABLE (FUN_00527450, called by the loader with `.PUNTOALTO` and
 * `.PUNTOBAJO`): the segment from the high point to the low one is walked from sector to sector
 * (FUN_006125a0); at the first edge where the sector it leaves is more than LADDER_DROP above the
 * next one there (FUN_00527070), that edge is the ladder's wall. The ladder then stands on the
 * high point projected on the wall's line (FUN_00428b40), LADDER_OFF_WALL into the lower side,
 * and the wall's height below the high point. Null (state 5) if there is no such edge.
 */
export function ladderWall(
  mesh: NavMesh,
  high: readonly [number, number, number],
  low: readonly [number, number, number],
): LadderWall | null {
  let index = locate(mesh, high[0], high[1], high[2])
  if (index < 0 || locate(mesh, low[0], low[1], low[2]) < 0) return null
  const a: Point = [high[0], high[1]]
  const dx = low[0] - a[0]
  const dy = low[1] - a[1]
  if (Math.hypot(dx, dy) < 1e-9) return null
  let t = 0
  for (let guard = 0; guard <= mesh.sectors.length; guard++) {
    const sector = mesh.sectors[index]!
    const exit = exitEdge(sector, a, dx, dy)
    t = Math.max(t, exit.t)
    if (t >= 1 || exit.edge < 0) return null
    const next = sector.neighbours[exit.edge]!
    if (next < 0) return null
    const x = a[0] + dx * t
    const y = a[1] + dy * t
    const drop = sectorZ(sector, x, y) - sectorZ(mesh.sectors[next]!, x, y)
    if (drop > LADDER_DROP) {
      const twin = twinEdge(mesh, next, index)
      if (twin < 0) return null
      const edge = climbEdge(mesh, index, exit.edge)
      const under = climbEdge(mesh, next, twin)
      const height = Math.trunc(drop)
      const [px, py] = onLine(edge, high[0], high[1])
      return {
        high: edge,
        low: under,
        height,
        x: px + under.nx * LADDER_OFF_WALL,
        y: py + under.ny * LADDER_OFF_WALL,
        z: high[2] - height,
        base: mesh.sectors[next]!.centreZ,
      }
    }
    index = next
  }
  return null
}

/** FUN_00428b40: (x, y) projected on the edge's line. */
export function onLine(edge: ClimbEdge, x: number, y: number): Point {
  const t = (x - edge.p[0]) * edge.ny - (y - edge.p[1]) * edge.nx
  return [edge.p[0] + t * edge.ny, edge.p[1] - t * edge.nx]
}

/**
 * The ladder's middle for its own answers (FUN_00527df0, FUN_00527f60): half the wall's height,
 * truncated, over the lower side's sector (`base`).
 */
export const ladderMiddle = (wall: LadderWall) => (wall.height >> 1) + wall.base

/**
 * The box a tap takes an unrolled ladder with (FUN_00527170 → FUN_0055aaa0), around its point on
 * the screen: with `c` = 0.8 times the wall's height, truncated, the hanging ladder, 20 wide from
 * 10 below its foot up `c`, if the higher side's normal points up the map (`ny` < 0: the wall
 * faces the camera); otherwise a 40 × 40 box above that. `[x, y, width, height]`.
 */
export function ladderBox(wall: LadderWall): [number, number, number, number] {
  const c = Math.trunc(wall.height * 0.8)
  return wall.high.ny < 0 ? [-10, 10 - c, 20, c] : [-10, 10 - c - 40, 40, 40]
}

/** What a commando's touch on the ladder (MSG_ACTUASOBRE) does. */
export type LadderTouch = 'climb' | 'unroll' | null

/**
 * MSG_ACTUASOBRE on a ladder (FUN_00527df0), from a commando at height `z`: unrolled (state 2), it
 * answers MSG_SOY_UNA_ESCALA and the commando climbs it; rolled up (4), it unrolls if the commando
 * is above its middle and it is let down from above (`.BAJA` 1, the default), or below it and it is
 * put up from below (`.BAJA` 0); otherwise nothing.
 */
export function ladderTouch(
  state: number,
  wall: LadderWall | null,
  params: LadderParams,
  z: number,
): LadderTouch {
  if (!wall) return null
  if (state === LADDER.unrolled) return 'climb'
  if (state !== LADDER.rolled) return null
  const middle = ladderMiddle(wall)
  return (params.fromAbove ? middle < z : z < middle) ? 'unroll' : null
}

/**
 * MSGA_ESCALA_GET_PUNTOS (FUN_00527fe0), which auUsar asks for (FUN_00432720): the two points to
 * use the ladder from, half the commando's radius from the ladder along each side's normal, and
 * their sectors. auUsar walks to the upper one if the commando stands above the middle of their
 * heights, to the lower one otherwise.
 */
export function ladderApproach(
  mesh: NavMesh,
  wall: LadderWall,
  radius: number,
  z: number,
): { point: Point; sector: number; z: number } {
  const k = radius * 0.5
  const side = (edge: ClimbEdge) => {
    const x = wall.x + edge.nx * k
    const y = wall.y + edge.ny * k
    const found = locate(mesh, x, y, sectorZ(mesh.sectors[edge.sector]!, x, y))
    const sector = found >= 0 ? found : edge.sector
    return { point: [x, y] as Point, sector, z: sectorZ(mesh.sectors[sector]!, x, y) }
  }
  const below = side(wall.low)
  const above = side(wall.high)
  return below.z + (above.z - below.z) * 0.5 < z ? above : below
}

/**
 * MSG_SOY_UNA_ESCALA to AuEscalar (FUN_00428f50): of the ladder's two edges, the upper side's if
 * the commando stands above the ladder's middle (its foot plus half its body, `bicho+0x58`), the
 * lower side's otherwise; and the commando is put on that side, at the ladder projected on the
 * edge's line and its radius + LADDER_STANCE from it, at its own height.
 */
export function ladderStance(
  wall: LadderWall,
  radius: number,
  z: number,
): { edge: ClimbEdge; point: Point } {
  const middle = wall.z + wall.height * LADDER_HEIGHT_SCALE * 0.5
  const edge = middle < z ? wall.high : wall.low
  const [px, py] = onLine(edge, wall.x, wall.y)
  const d = radius + LADDER_STANCE
  return { edge, point: [px + edge.nx * d, py + edge.ny * d] }
}
