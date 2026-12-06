// The shape of a vision cone on the map, as ClassVisionVista builds it: each slice is a triangle
// (the far edge is straight), cut by what the SEC says cannot be seen through, split into pieces
// over each sector it covers and, at half the range, into the near and the far zone. Geometry
// only: nobody is seen. See docs/motor/vision.md.

import {
  containsPoint,
  cross,
  sectorZ,
  type NavMesh,
  type NavSector,
  type Point,
} from './nav/navMesh'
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

/**
 * The nearest thing seen across the slice: 1/depth as a line `a + b·v` over [v0, v1]. `whole`
 * is the game's `+0x2c`: the span's triangle lies on the eyes' plane only, so it is drawn whole
 * instead of cut sector by sector.
 */
interface Span {
  v0: number
  v1: number
  a: number
  b: number
  whole: boolean
}

/** How far apart two spans may be and still be merged into one (FUN_005fa6a0). */
const MERGE_TOLERANCE = 0.75

/**
 * The slice's visibility profile (the game's list of segments): the far edge at the range, and
 * every occluding edge nearer than it in front. As 1/depth, a world segment is a straight line
 * in `v`, so the nearest one is the highest.
 */
class Profile {
  spans: Span[]

  constructor(range: number, whole: boolean) {
    this.spans = [{ v0: -1, v1: 1, a: 1 / range, b: 0, whole }]
  }

  /** The world points where a span starts and ends. */
  ends(f: Frame, span: Span): [Point, Point] {
    return [
      toWorld(f, span.v0, 1 / (span.a + span.b * span.v0)),
      toWorld(f, span.v1, 1 / (span.a + span.b * span.v1)),
    ]
  }

  /**
   * A sector off the eyes' plane is behind an edge seen through (FUN_005fb030): every span whose
   * triangle touches it is no longer whole. All of them if the eyes are in it; else a span with
   * an end in it, a vertex of it strictly inside the triangle, or an edge of it crossing either
   * side of the triangle.
   */
  unmark(f: Frame, sector: NavSector): void {
    const eye: Point = [f.x, f.y]
    const inside = (p: Point) => containsPoint(sector.points, p[0], p[1])
    const all = inside(eye)
    for (const span of this.spans) {
      if (!span.whole) continue
      if (all) {
        span.whole = false
        continue
      }
      const [p, q] = this.ends(f, span)
      const n = sector.points.length
      const touches =
        inside(p) ||
        inside(q) ||
        sector.points.some((v) => strictlyInside(v, eye, p, q)) ||
        sector.points.some((a, i) => {
          const b = sector.points[(i + 1) % n]!
          return crosses(eye, p, a, b) || crosses(eye, q, a, b)
        })
      if (touches) span.whole = false
    }
  }

  /**
   * Merges each span into the one before when both are whole or both are not and they are one
   * straight line within 0.75 (FUN_005fa6a0): the depths meet at the joint, the sides too, and
   * the line from the first one's start to the second one's end passes by the joint.
   */
  merge(): void {
    const depth = (s: Span, v: number) => 1 / (s.a + s.b * v)
    const out: Span[] = []
    for (const span of this.spans) {
      const last = out[out.length - 1]
      if (last && last.whole === span.whole) {
        const v = span.v0
        const u = depth(span, v)
        const end = depth(last, last.v1)
        // The chord from the last one's start to this one's end, as 1/depth over v.
        const r0 = 1 / depth(last, last.v0)
        const r1 = 1 / depth(span, span.v1)
        const b = (r1 - r0) / (span.v1 - last.v0)
        const a = r0 - b * last.v0
        if (
          Math.abs(u - end) < MERGE_TOLERANCE &&
          Math.abs(v * u - last.v1 * end) < MERGE_TOLERANCE &&
          Math.abs(1 / (a + b * v) - u) < MERGE_TOLERANCE
        ) {
          out[out.length - 1] = { v0: last.v0, v1: span.v1, a, b, whole: span.whole }
          continue
        }
      }
      out.push(span)
    }
    this.spans = out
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
        // A part taken by the new line keeps the span's mark (FUN_005fa800).
        out.push({ v0, v1, ...(nearer ? { a, b } : { a: span.a, b: span.b }), whole: span.whole })
      }
    }
    this.spans = out
  }
}

/** `v` strictly inside the triangle e–p–q, whichever way it turns (FUN_005fb030). */
function strictlyInside(v: Point, e: Point, p: Point, q: Point): boolean {
  const a = cross(e, p, v)
  const b = cross(p, q, v)
  const c = cross(q, e, v)
  return (a > 0 && b > 0 && c > 0) || (a < 0 && b < 0 && c < 0)
}

/** The segments e–p and a–b cross, ends excluded (FUN_005fb030). */
function crosses(e: Point, p: Point, a: Point, b: Point): boolean {
  const rx = p[0] - e[0]
  const ry = p[1] - e[1]
  const sx = b[0] - a[0]
  const sy = b[1] - a[1]
  const den = rx * sy - ry * sx
  if (den === 0) return false
  const t = ((a[0] - e[0]) * sy - (a[1] - e[1]) * sx) / den
  const s = ((a[0] - e[0]) * ry - (a[1] - e[1]) * rx) / den
  return t > 0 && t < 1 && s > 0 && s < 1
}

/**
 * Walks the sectors from the eyes' one, as FUN_005fd100: every edge that falls in the slice is
 * either seen through into the next sector or, if there is none, it is an occluder (0x10) or
 * it stands above the eyes (FUN_005fc090), it adds to the profile. A sector seen into that is
 * sloped, not drawn or at another height than the eyes' one unmarks the whole spans it touches.
 * Returns the sectors to draw: the ones the slice reaches, but not the ones flagged 0x100 (not
 * walkable).
 */
function walk(mesh: NavMesh, f: Frame, start: number, profile: Profile): number[] {
  const startZ = mesh.sectors[start]!.centreZ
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
      if (!(vHi > -1 && vLo < 1 && (up < f.range || uq < f.range) && (up >= 1 || uq >= 1))) continue
      reached = true
      const to = sector.neighbours[e]!
      const next = to >= 0 ? mesh.sectors[to]! : null
      if (!next || sectorVisionFlags(next) & OCCLUDER || blocksSight(sector, next, p, q, f.z)) {
        if (to !== start) profile.add(f, p, q)
      } else if (!visited.has(to)) {
        if (sectorVisionFlags(next) & (SLOPED | NOT_DRAWN) || next.centreZ !== startZ)
          profile.unmark(f, next)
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

/** `points`' bounding box misses the sector's. */
function missesBounds(points: readonly Point[], sector: NavSector): boolean {
  const { x0, y0, x1, y1 } = sector.bounds
  let ax = Infinity
  let ay = Infinity
  let bx = -Infinity
  let by = -Infinity
  for (const [x, y] of points) {
    ax = Math.min(ax, x)
    ay = Math.min(ay, y)
    bx = Math.max(bx, x)
    by = Math.max(by, y)
  }
  return bx < x0 || ax > x1 || by < y0 || ay > y1
}

/** `points` cut to the sector, or nothing. */
function clipToSector(points: Point[], sector: NavSector): Point[] {
  if (missesBounds(points, sector)) return []
  const piece = clipConvex(points, sector.points)
  return piece.length >= 3 && Math.abs(area(piece)) > 1e-6 ? piece : []
}

/**
 * The pieces of the cone, per slice as FUN_005fd550: each whole span's triangle on the eyes'
 * sector, uncut; the other spans cut to each sector drawn, the spans in a row that reach it
 * merged into one polygon (FUN_005fcd40). Every piece is split at half the range, depth along
 * the look (FUN_005fc310: near "C", far "L"). `eyeSector` is the sector under the viewer; -1
 * gives nothing.
 */
export function conePieces(mesh: NavMesh, cone: VisionCone, eyeSector: number): ConePiece[] {
  const start = mesh.sectors[eyeSector]
  if (eyeSector < 0 || !start) return []
  const pieces: ConePiece[] = []
  for (const wedge of coneWedges(cone)) {
    const f = frameOf(cone, wedge.angle, wedge.aperture)
    // The first span is whole when the eyes' sector is flat and drawn (FUN_005fdb30).
    const profile = new Profile(f.range, (sectorVisionFlags(start) & (SLOPED | NOT_DRAWN)) === 0)
    const drawn = walk(mesh, f, eyeSector, profile)
    if (drawn.length === 0) continue
    profile.merge()
    const eye: Point = [f.x, f.y]
    const spans = profile.spans.map((span) => ({ whole: span.whole, ends: profile.ends(f, span) }))
    // Split at a depth of half the range: (x, y)·(cos, sin) against the eyes' depth + near.
    const d = f.x * f.cos + f.y * f.sin + cone.near
    const add = (sector: number, piece: Point[]) => {
      if (area(piece) < 0) piece.reverse()
      for (const near of [true, false]) {
        const sign = near ? -1 : 1
        const part = clipHalf(piece, sign * f.cos, sign * f.sin, -sign * d)
        if (part.length >= 3 && Math.abs(area(part)) > 1e-6)
          pieces.push({ sector, near, points: part })
      }
    }
    // The game hands the whole ones to the first sector drawn, the eyes' one.
    for (const { whole, ends } of spans) if (whole) add(drawn[0]!, [eye, ...ends])
    if (spans.every((s) => s.whole)) continue
    for (const index of drawn) {
      const sector = mesh.sectors[index]!
      let run: Point[] = []
      const flush = () => {
        if (run.length > 0) {
          const piece = clipToSector([eye, ...run], sector)
          if (piece.length > 0) add(index, piece)
        }
        run = []
      }
      for (const { whole, ends } of spans) {
        if (whole || clipToSector([eye, ...ends], sector).length === 0) flush()
        else run.push(...ends)
      }
      flush()
    }
  }
  return pieces
}
