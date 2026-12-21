// Explosions (FUN_00575670 → FUN_005754e0): what an explosion is, the impact types it carries, who
// it reaches and the line it needs to reach them. Pure: the world decides what each hit does.
// docs/motor/explosiones.md.

import { containsPoint, exitEdge, locate, type NavMesh, type Point } from './nav/navMesh'

export type Vec3 = readonly [number, number, number]

/**
 * The impact types (the table at `0x76afc0`, read by FUN_00587840 and by the `.IMPACTOS` of
 * ReceptorImpactosPorNumero): the index is the type MSGA_IMPACTO carries.
 */
export const IMPACT_TYPE_NAMES = [
  'DISPARO',
  'BOMBA',
  'EXPLOSIONMENOR',
  'ATROPELLO',
  'MORDISCO',
  'FUEGO',
  'ELECTRICO',
  'CUCHILLADA',
  'JERINGUILLA',
  'JERINGUILLALETAL',
  'APLASTAMIENTO',
  'PEPINAZOTANQUE',
  'BALLESTA',
  'ARPON',
  'CEPO',
  'LANZALLAMAS',
  'EXPLOTAVEH',
  'EXPLOTACASA',
] as const

/** The impact types by name (`IMPACT_TYPE_NAMES`). */
export const IMPACT = {
  shot: 0,
  bomb: 1,
  minorBlast: 2,
  runOver: 3,
  fire: 5,
  electric: 6,
  knife: 7,
  crush: 0xa,
  tankShell: 0xb,
  trap: 0xe,
  flamethrower: 0xf,
  vehicleBlast: 0x10,
  houseBlast: 0x11,
} as const

/** The type of an impact by its name (case ignored), or -1. */
export function impactTypeByName(name: string): number {
  return (IMPACT_TYPE_NAMES as readonly string[]).indexOf(name.toUpperCase())
}

/**
 * FUN_004d5e50: the impacts that blow something up, the ones ClassAcExplotaBase (houses, trees)
 * and the barrel take: a shot, a bomb, a minor explosion, being run over, fire, a crush, a tank's
 * shell, a vehicle's and a house's explosions.
 */
const BLOWS_UP = new Set([0, 1, 2, 3, 5, 0xa, 0xb, 0x10, 0x11])
/** FUN_004e37a0: the barrel's second test, which adds electricity and the flamethrower. */
const BARREL_ALSO = new Set([0, 1, 2, 5, 6, 0xb, 0xf, 0x10, 0x11])

/** An impact of this type may blow up a house or a tree (FUN_004d5e50). */
export const blowsUp = (type: number) => BLOWS_UP.has(type)

/**
 * acBarrilExpl's MSGA_IMPACTO (FUN_004e3ed0): the types that make the barrel explode, either
 * test (FUN_004d5e50 or FUN_004e37a0). Not the knife nor the trap.
 */
export const explodesBarrel = (type: number) => BLOWS_UP.has(type) || BARREL_ALSO.has(type)

/**
 * An explosion (the record FUN_005754e0 builds): its point, the sector under it, the impact it
 * carries to whoever it reaches, how far it reaches and who made it (it never hits itself).
 */
export interface Blast {
  x: number
  y: number
  z: number
  sector: number
  type: number
  radius: number
  power: number
  from: string | null
}

/**
 * The barrel's explosion (FUN_004e42f0 → FUN_00575670(barril, 2, 100.0, 20000.0)): a minor
 * explosion, fixed in the code (BARRIL.MAC gives no parameters).
 */
export const BARREL_BLAST = { type: IMPACT.minorBlast, radius: 100, power: 20000 } as const

/**
 * How high above an explosion's point its lines start (`0x6e2568`, 40.0): to the characters and
 * objects around it (FUN_005754e0 keeps the point 40 higher in what it passes FUN_005750a0) and
 * to the houses and trees (FUN_00598140).
 */
export const BLAST_EYE_HEIGHT = 40

/**
 * FUN_0043f300 → FUN_0043f230: an element around the explosion, by its volume of collision against
 * a cylinder of the explosion's radius across and high, standing on its point (FUN_0043e170): its
 * foot no higher than the cylinder's top and its top above the cylinder's foot, and across:
 * - a cylinder (case 2): closer than the two radii together;
 * - a prism (`polygon`, its points on the map; case 6): closer than the explosion's radius and the
 *   farthest of its points (`radius`, `+0x54`) together, and then the circle of the explosion and
 *   the polygon overlap (FUN_0043db30; INFERRED: the same overlap as FUN_0061ed50's).
 * The game walks its grid of elements (cells of 256, FUN_00583e70) over the point ± (radius + 0.5)
 * first.
 *
 * The heights' test is not symmetric: the second's foot no higher than the first's top, and the
 * first's foot below the second's top. Here the explosion is the first; `bodyFirst`, the body is:
 * the physics' contacts with the dust (FUN_0043f4a0), where the one that looks for contacts (a
 * body with a simulator) is the first and the dust, which has none, the second. So the dust at
 * the top of a body touches it (a turret's, born at the top of its target).
 */
export function blastAround(
  blast: Blast,
  body: {
    x: number
    y: number
    z: number
    radius: number
    height: number
    polygon?: readonly Point[] | null
  },
  bodyFirst = false,
): boolean {
  const high = bodyFirst
    ? blast.z <= body.z + body.height && body.z < blast.z + blast.radius
    : body.z <= blast.z + blast.radius && blast.z < body.z + body.height
  if (!high) return false
  const reach = blast.radius + body.radius
  const dx = Math.abs(body.x - blast.x)
  const dy = Math.abs(body.y - blast.y)
  if (body.polygon && body.polygon.length >= 3)
    return (
      dx * dx + dy * dy < reach * reach &&
      circleTouchesPolygon(blast.x, blast.y, blast.radius, body.polygon)
    )
  return dx <= reach && dy < reach && dx * dx + dy * dy < reach * reach
}

/**
 * A volume of collision (`bicho+0x50`): a cylinder (type 2: `+0x54` radius, `+0x58` height) or a
 * prism over a polygon (type 4: `+0x58` height, the points), its points here on the map.
 */
export type Volume =
  | { kind: 'cylinder'; radius: number; height: number }
  | { kind: 'prism'; points: readonly Point[]; height: number }

/** Something an explosion may reach: where it stands (its foot) and the sector under it. */
export interface Reachable {
  x: number
  y: number
  z: number
  sector: number
  volume: Volume
}

/**
 * FUN_00598140's overlap (FUN_0061efe0) between the explosion's volume, a cylinder of the
 * explosion's radius across and its radius high with its middle at the explosion's point, and the
 * element's volume:
 * - the heights overlap: the element's foot no higher than the cylinder's top, and its top no
 *   lower than the cylinder's foot;
 * - a cylinder (FUN_0061dbc0): its point closer across than the radius of the explosion (the
 *   element's own radius does not count);
 * - a prism (FUN_0061ed50): the circle of the explosion and the polygon overlap (the point inside,
 *   or an edge or a corner closer than the radius).
 */
export function blastTouches(blast: Blast, element: Reachable): boolean {
  const foot = blast.z - blast.radius * 0.5
  const { volume } = element
  if (element.z > foot + blast.radius || foot > element.z + volume.height) return false
  if (volume.kind === 'cylinder')
    return (blast.x - element.x) ** 2 + (blast.y - element.y) ** 2 < blast.radius ** 2
  return circleTouchesPolygon(blast.x, blast.y, blast.radius, volume.points)
}

/**
 * A character in contact with an element (MSGA_COLISION_DINAMICA, the physics' phase 0x10,
 * FUN_00440010 → FUN_0043f4a0 → FUN_0043e170, the character first): the heights overlap (the
 * element's foot at most at the character's top, `z el ≤ z + height`, and the character's foot
 * below the element's top, `z < z el + height el`) and, across, two cylinders overlap
 * (`d² < (r + r el)²`). ASSUMPTION: against a polygon (FUN_0043db30, not read), the circle and the
 * polygon overlap, as the explosion's (`blastTouches`).
 */
export function bodyTouches(
  body: { x: number; y: number; z: number; radius: number; height: number },
  element: Omit<Reachable, 'sector'>,
): boolean {
  const { volume } = element
  if (body.z >= element.z + volume.height || element.z > body.z + body.height) return false
  if (volume.kind === 'prism')
    return circleTouchesPolygon(body.x, body.y, body.radius, volume.points)
  const reach = body.radius + volume.radius
  return (body.x - element.x) ** 2 + (body.y - element.y) ** 2 < reach * reach
}

function circleTouchesPolygon(x: number, y: number, r: number, points: readonly Point[]): boolean {
  if (points.length < 3 || containsPoint(points as Point[], x, y)) return true
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i]!
    const [bx, by] = points[(i + 1) % points.length]!
    const ex = bx - ax
    const ey = by - ay
    const len2 = ex * ex + ey * ey
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / len2)) : 0
    if ((ax + t * ex - x) ** 2 + (ay + t * ey - y) ** 2 < r * r) return true
  }
  return false
}

/**
 * The line of an explosion (FUN_00612840), from `from` (in `fromSector`) to `to` (in `toSector`):
 * sector by sector along the segment, through the edge each one is left by (FUN_00612130). It
 * gets there when it reaches the sector of `to`, or `to` inside the sector it is in. It stops at an
 * edge with nothing behind, and where the ground rises above the line: at each edge crossed, the
 * higher of the two sectors' heights (`sector+0x10`, the plane at the centroid) against the
 * line's slope from `from`. Unlike a shot's (FUN_006149e0), the sectors that hide do not stop it,
 * nor the trunks.
 */
export function explosionLine(
  mesh: NavMesh,
  from: Vec3,
  fromSector: number,
  to: Vec3,
  toSector: number,
): boolean {
  if (fromSector < 0) return false
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const length = Math.hypot(dx, dy)
  const slope = dz / length
  let highest = -1e10
  let index = fromSector
  let t = 0
  for (let guard = 0; guard < mesh.sectors.length; guard++) {
    const sector = mesh.sectors[index]!
    const exit = exitEdge(sector, [from[0], from[1]], dx, dy)
    t = Math.max(t, exit.t)
    if (t >= 1 || exit.edge < 0 || containsPoint(sector.points, to[0], to[1]))
      return highest <= slope
    const next = sector.neighbours[exit.edge]!
    if (next < 0) return false
    if (next === toSector) return true
    const behind = mesh.sectors[next]!
    const rise = (Math.max(sector.centreZ, behind.centreZ) - from[2]) / (t * length)
    if (rise > highest) highest = rise
    if (slope < rise) return false
    index = next
  }
  return false
}

/**
 * The sector under (x, y) for an element whose sector is `sector` (FUN_00612dd0): that one if the
 * point is in it, otherwise the one under the point.
 */
function sectorAt(mesh: NavMesh, sector: number, x: number, y: number, z: number): number {
  const own = mesh.sectors[sector]
  if (own && containsPoint(own.points, x, y)) return sector
  return locate(mesh, x, y, z)
}

/**
 * FUN_005750a0: the explosion reaches a character or an object it found around it
 * (`blastAround`). Yes if its top (its foot plus its height) is less than 1 across from the
 * explosion's point; otherwise the line (`explosionLine`) from the point raised BLAST_EYE_HEIGHT to
 * its top.
 */
export function blastReachesBody(
  mesh: NavMesh,
  blast: Blast,
  body: { x: number; y: number; z: number; height: number; sector: number },
): boolean {
  const top: Vec3 = [body.x, body.y, body.z + body.height]
  const from: Vec3 = [blast.x, blast.y, blast.z + BLAST_EYE_HEIGHT]
  if (Math.hypot(top[0] - from[0], top[1] - from[1]) < 1) return true
  const toSector = sectorAt(mesh, body.sector, top[0], top[1], top[2])
  return explosionLine(mesh, from, blast.sector, top, toSector)
}

/**
 * FUN_005932e0: the explosion reaches a house or a tree its volume touches (`blastTouches`). From
 * the element's top towards the explosion's point raised BLAST_EYE_HEIGHT, the point where that
 * line leaves its volume (a cylinder: its radius over the distance across, FUN_0041d1f0; a prism:
 * the farthest edge the line crosses); then the line (`explosionLine`) from the raised point to
 * that one. Less than 1 across from it, yes.
 */
export function blastReachesVolume(mesh: NavMesh, blast: Blast, element: Reachable): boolean {
  const from: Vec3 = [blast.x, blast.y, blast.z + BLAST_EYE_HEIGHT]
  const top: Vec3 = [element.x, element.y, element.z + element.volume.height]
  const dx = from[0] - top[0]
  const dy = from[1] - top[1]
  const dz = from[2] - top[2]
  const across = Math.hypot(dx, dy)
  if (across < 1) return true
  const { volume } = element
  let t = 0
  if (volume.kind === 'cylinder') t = volume.radius / across
  else {
    const n = volume.points.length
    for (let i = 0; i < n; i++) {
      const hit = rayCrossesEdge(top, dx, dy, volume.points[(i + n - 1) % n]!, volume.points[i]!)
      if (hit !== null && hit > t) t = hit
    }
  }
  const at: Vec3 = [top[0] + t * dx, top[1] + t * dy, top[2] + t * dz]
  const toSector = sectorAt(mesh, element.sector, at[0], at[1], at[2])
  return explosionLine(mesh, from, blast.sector, at, toSector)
}

/** Where along `o + t·(dx, dy)` the segment a–b is crossed (FUN_00437540), or null. */
function rayCrossesEdge(o: Vec3, dx: number, dy: number, a: Point, b: Point): number | null {
  const ex = b[0] - a[0]
  const ey = b[1] - a[1]
  const den = dx * ey - dy * ex
  if (Math.abs(den) < 1e-12) return null
  const ax = a[0] - o[0]
  const ay = a[1] - o[1]
  const t = (ax * ey - ay * ex) / den
  const s = (ax * dy - ay * dx) / den
  return t >= 0 && s >= 0 && s <= 1 ? t : null
}
