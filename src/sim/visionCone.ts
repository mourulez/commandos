// The shape of a vision cone on the map, as ClassVisionVista builds it: each slice is a triangle
// (the far edge is straight), cut by what the SEC says cannot be seen through, split into pieces
// over each sector it covers and, at half the range, into the near and the far zone. Geometry
// only: nobody is seen. See docs/motor/vision.md.

import { sectorZ, type NavMesh, type NavSector, type Point } from './nav/navMesh'
import { coneWedges, type VisionCone } from './vision'

/** A piece of the cone over one sector: drawn in the "cerca" (near) or the "lejos" colour. */
export interface ConePiece {
  /** Index in `NavMesh.sectors`: the piece lies on its plane. */
  sector: number
  near: boolean
  /** World points, turning the way of a positive shoelace area. */
  points: Point[]
}

/**
 * The sector flags the game keeps (`sector+0x50`, SEC loader FUN_006143c0): 1 when the plane is
 * not flat, then the file's flags & 0x3dc, without 0x100 unless the sector is not walkable (4).
 * 0x10 is the occluder.
 */
export function sectorVisionFlags(sector: Pick<NavSector, 'kx' | 'ky' | 'flags'>): number {
  let flags = sector.flags & 0x3dc
  if ((flags & 4) === 0) flags &= ~0x100
  return flags | (sector.kx !== 0 || sector.ky !== 0 ? 1 : 0)
}

const SLOPED = 1
const OCCLUDER = 0x10
const NOT_DRAWN = 0x100

/** One slice's frame (FUN_005fdb30): eyes, direction, tan of half the opening, range. */
interface Frame {
  x: number
  y: number
  z: number
  cos: number
  sin: number
  tan: number
  range: number
}

function frameOf(cone: VisionCone, angle: number, aperture: number): Frame {
  // The opening of a slice is kept between 1° and 160°.
  const open = Math.min(160, Math.max(1, aperture))
  const rad = angle * 0.017453292
  return {
    x: cone.x,
    y: cone.y,
    z: cone.z,
    cos: Math.cos(rad),
    sin: Math.sin(rad),
    tan: Math.tan(open * 0.017453292 * 0.5),
    range: cone.range,
  }
}

/**
 * A world point in the slice's space (FUN_005fa0a0): `u` the depth along the look, `v` the side,
 * −1 and 1 on the slice's edges. The depth is kept at 0.001 at least.
 */
function toCone(f: Frame, x: number, y: number): [number, number] {
  const dx = x - f.x
  const dy = y - f.y
  let u = dx * f.cos + dy * f.sin
  if (Math.abs(u) < 0.001) u = 0.001
  return [u, (f.cos * dy - f.sin * dx) / (Math.abs(u) * f.tan)]
}

/** Back from (v, depth) to the world. */
function toWorld(f: Frame, v: number, u: number): Point {
  const side = v * u * f.tan
  return [f.x + u * f.cos - side * f.sin, f.y + u * f.sin + side * f.cos]
}

/** The nearest thing seen across the slice: 1/depth as a line `a + b·v` over [v0, v1]. */
interface Span {
  v0: number
  v1: number
  a: number
  b: number
}

/**
 * The slice's visibility profile (the game's list of segments): the far edge at the range, and
 * every occluding edge nearer than it in front. As 1/depth, a world segment is a straight line
 * in `v`, so the nearest one is the highest.
 */
class Profile {
  spans: Span[]

  constructor(range: number) {
    this.spans = [{ v0: -1, v1: 1, a: 1 / range, b: 0 }]
  }

  /** Adds the world segment p–q, cut to a depth of 1 at least (FUN_005fada0). */
  add(f: Frame, p: Point, q: Point): void {
    const up = (p[0] - f.x) * f.cos + (p[1] - f.y) * f.sin
    const uq = (q[0] - f.x) * f.cos + (q[1] - f.y) * f.sin
    if (up < 1 && uq < 1) return
    // Cut where it crosses the depth of 1.
    if (up < 1 || uq < 1) {
      const t = (1 - up) / (uq - up)
      const cut: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
      if (up < 1) p = cut
      else q = cut
    }
    let [ua, va] = toCone(f, ...p)
    let [ub, vb] = toCone(f, ...q)
    if (vb < va) [ua, va, ub, vb] = [ub, vb, ua, va]
    if (vb - va < 0.001 || vb <= -1 || va >= 1) return
    const b = (1 / ub - 1 / ua) / (vb - va)
    const a = 1 / ua - b * va
    this.insert(Math.max(-1, va), Math.min(1, vb), a, b)
  }

  private insert(s0: number, s1: number, a: number, b: number): void {
    const out: Span[] = []
    for (const span of this.spans) {
      const lo = Math.max(span.v0, s0)
      const hi = Math.min(span.v1, s1)
      if (hi <= lo) {
        out.push(span)
        continue
      }
      // Where the new line is nearer (higher) than the span's, inside [lo, hi].
      const cuts = [span.v0, lo]
      const db = b - span.b
      if (db !== 0) {
        const r = (span.a - a) / db
        if (r > lo && r < hi) cuts.push(r)
      }
      cuts.push(hi, span.v1)
      for (let i = 0; i + 1 < cuts.length; i++) {
        const v0 = cuts[i]!
        const v1 = cuts[i + 1]!
        if (v1 - v0 <= 0) continue
        const mid = (v0 + v1) * 0.5
        const inside = mid > lo && mid < hi
        const nearer = inside && a + b * mid > span.a + span.b * mid
        out.push(nearer ? { v0, v1, a, b } : { v0, v1, a: span.a, b: span.b })
      }
    }
    this.spans = out
  }
}

/**
 * Walks the sectors from the eyes' one, as FUN_005fd100: every edge that falls in the slice is
 * either seen through into the next sector or, if there is none, it is an occluder (0x10) or
 * it stands above the eyes (FUN_005fc090), it adds to the profile. Returns the sectors to draw:
 * the ones the slice reaches, but not the ones flagged 0x100 (not walkable).
 */
function walk(mesh: NavMesh, f: Frame, start: number, profile: Profile): number[] {
  const visited = new Set([start])
  const queue = [start]
  const drawn: number[] = []
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head]!
    const sector = mesh.sectors[index]!
    let reached = false
    const n = sector.points.length
    for (let e = 0; e < n; e++) {
      const p = sector.points[e]!
      const q = sector.points[(e + 1) % n]!
      const [up, vp] = toCone(f, ...p)
      const [uq, vq] = toCone(f, ...q)
      const vLo = Math.min(vp, vq)
      const vHi = Math.max(vp, vq)
      if (!(vHi > -1 && vLo < 1 && (up < f.range || uq < f.range) && (up >= 1 || uq >= 1)))
        continue
      reached = true
      const to = sector.neighbours[e]!
      const next = to >= 0 ? mesh.sectors[to]! : null
      if (!next || sectorVisionFlags(next) & OCCLUDER || blocksSight(sector, next, p, q, f.z)) {
        if (to !== start) profile.add(f, p, q)
      } else if (!visited.has(to)) {
        visited.add(to)
        queue.push(to)
      }
    }
    if (reached && !(sectorVisionFlags(sector) & NOT_DRAWN)) drawn.push(index)
  }
  return drawn
}

/**
 * The edge p–q between two sectors hides what is behind (FUN_005fc090): with both flat, when
 * either is above the eyes; with a slope, when both planes are above the eyes at both ends.
 */
function blocksSight(a: NavSector, b: NavSector, p: Point, q: Point, eyes: number): boolean {
  if (!(sectorVisionFlags(a) & SLOPED) && !(sectorVisionFlags(b) & SLOPED)) {
    return a.centreZ > eyes || b.centreZ > eyes
  }
  return [a, b].every((s) => sectorZ(s, ...p) > eyes && sectorZ(s, ...q) > eyes)
}

/** Keeps the part of `points` on the inner side of the line a·x + b·y + c ≥ 0. */
function clipHalf(points: Point[], a: number, b: number, c: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!
    const q = points[(i + 1) % points.length]!
    const dp = a * p[0] + b * p[1] + c
    const dq = a * q[0] + b * q[1] + c
    if (dp >= 0) out.push(p)
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq)
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
  }
  return out
}

/** `points` cut to the convex polygon `clip`, whichever way it turns. */
function clipConvex(points: Point[], clip: readonly Point[]): Point[] {
  const turn = area(clip) >= 0 ? 1 : -1
  let out = points
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const [x0, y0] = clip[i]!
    const [x1, y1] = clip[(i + 1) % clip.length]!
    // The inside is on the side the polygon turns to: a·x + b·y + c ≥ 0.
    const a = turn * (y0 - y1)
    const b = turn * (x1 - x0)
    out = clipHalf(out, a, b, -(a * x0 + b * y0))
  }
  return out
}

const area = (points: readonly Point[]) =>
  points.reduce((sum, [x0, y0], i) => {
    const [x1, y1] = points[(i + 1) % points.length]!
    return sum + x0 * y1 - x1 * y0
  }, 0) * 0.5

/**
 * The pieces of the cone: per slice, the visible area cut into the sectors it lies on and split
 * at half the range, depth along the look (FUN_005fc310: near "C", far "L"). `eyeSector` is the
 * sector under the viewer; -1 gives nothing.
 */
export function conePieces(mesh: NavMesh, cone: VisionCone, eyeSector: number): ConePiece[] {
  if (eyeSector < 0 || !mesh.sectors[eyeSector]) return []
  const pieces: ConePiece[] = []
  for (const wedge of coneWedges(cone)) {
    const f = frameOf(cone, wedge.angle, wedge.aperture)
    const profile = new Profile(f.range)
    const drawn = walk(mesh, f, eyeSector, profile)
    const eye: Point = [f.x, f.y]
    for (const span of profile.spans) {
      const a = toWorld(f, span.v0, 1 / (span.a + span.b * span.v0))
      const b = toWorld(f, span.v1, 1 / (span.a + span.b * span.v1))
      const triangle: Point[] = area([eye, a, b]) >= 0 ? [eye, a, b] : [eye, b, a]
      for (const index of drawn) {
        const sector = mesh.sectors[index]!
        const b0 = sector.bounds
        const tx = triangle.map((p) => p[0])
        const ty = triangle.map((p) => p[1])
        if (Math.max(...tx) < b0.x0 || Math.min(...tx) > b0.x1) continue
        if (Math.max(...ty) < b0.y0 || Math.min(...ty) > b0.y1) continue
        const piece = clipConvex(triangle, sector.points)
        if (piece.length < 3) continue
        // Split at a depth of half the range: (x, y)·(cos, sin) against the eyes' depth + near.
        const d = f.x * f.cos + f.y * f.sin + cone.near
        for (const near of [true, false]) {
          const sign = near ? -1 : 1
          const part = clipHalf(piece, sign * f.cos, sign * f.sin, -sign * d)
          if (part.length >= 3 && Math.abs(area(part)) > 1e-6)
            pieces.push({ sector: index, near, points: part })
        }
      }
    }
  }
  return pieces
}
