// The shot, common to every weapon: the record a weapon fills (on the stack, in the game) and
// resolves (FUN_005d18b0), the line it flies along (FUN_005d04d0) and its range (FUN_005cf680).
// The commandos' pistol, rifle and submachine gun and the soldiers' weapons (ClassAcDisparar,
// soldierGun.ts) fill it.
// Pure. See docs/motor/disparo.md.

import { containsPoint, exitEdge, locate, sectorZ, type NavMesh } from './nav/navMesh'
import { NOISE, type Noise, type NoiseMade } from './noise'
import type { ObstacleField } from './nav/obstacles'
import {
  PISTOL_SOUND,
  RIFLE_SOUND,
  SCOPE_SOUND,
  type AttachedSound,
  type PlayedSound,
} from './sound'
import { sectorVisionFlags } from './visionCone'

export type Vec3 = readonly [number, number, number]

/** The occluder flag of a sector (`sector+0x50`), as for the vision cone. */
const OCCLUDER = 0x10

/** Something a shot leaves from or goes to: a character or an object standing on the map. */
export interface ShotBody {
  x: number
  y: number
  z: number
  /** `bicho+0x58`: the height of its eyes, `Unit.height`. */
  height: number
}

/**
 * The record of a shot (§2.5 of docs/motor/disparo.md), without the fields of its callbacks:
 * who fires, from where to where, who it reaches, what the impact is, the noise and the sound,
 * and the effect it leaves where it misses.
 */
export interface ShotRecord {
  /** `+0x00`. */
  shooter: string
  /** `+0x04..+0x0c`: its shot point. */
  from: Vec3
  /** `+0x14..+0x1c`: where it ends, cut by the line and the range. */
  to: Vec3
  /** `+0x10`: the element it reaches (a character or an object), or null: it misses. */
  hit: string | null
  /** `+0x24`, `+0x28`: MSGA_IMPACTO's type and power. */
  impact: { type: number; power: number }
  /** `+0x30`: reaching nobody, it makes the noise PING where it ends (`PING`). */
  ping: boolean
  /** `+0x34`, `+0x3c`, `+0x40`: the noise of the shot for the ears. */
  noise: NoiseMade | null
  /** `+0x38`: its sound, played once at `from`. */
  sound: AttachedSound | null
  /** `+0x44`, `+0x4c`, `+0x50`: missed, the effect left at `to`. */
  missEffect: { anim: string; sequence: string } | null
  /** What the miss's dust hits with (ClassAcPuff), a submachine gun's bullet; null: nothing. */
  puff: Puff | null
}

/**
 * What a submachine gun bullet's dust hits with (FUN_005d1380 → ClassAcPuff, FUN_005d0840): the
 * first element of the physics' list that touches it while it lasts gets MSGA_IMPACTO of this
 * type and power from `from`, if its side is `side` (null: any, the game's −1).
 */
export interface Puff {
  /** `+0x2c` of the record (the puff's `+0x2c`). */
  power: number
  /** `+0x24` (the puff's `+0x30`): MSGA_IMPACTO's type. */
  type: number
  /** `+0x20` (the puff's `+0x34`): the side it hits; null for any (−1). */
  side: 0 | 1 | 2 | null
  /** `+0x48` (the puff's `+0x28`): it hits once, the first one; its power goes to 0. */
  once: boolean
  /** The shooter (the puff's `+0x40`). */
  from: string
}

/** How a weapon shoots: what the game's functions of each weapon write in the record. */
export interface WeaponShot {
  /** How far it reaches: past it, the shot is cut and reaches nobody. Null: no limit. */
  range: number | null
  impact: { type: number; power: number }
  ping: boolean
  noise: NoiseMade | null
  sound: AttachedSound | null
  missEffect: { anim: string; sequence: string } | null
}

/** One of the effects a shot leaves on the map: played once, in place. */
export interface ShotEffect {
  anim: string
  sequence: string
  /** Ticks it plays: its sequence's `b`. */
  ticks: number
}

/** The muzzle flash of the pistol: DISPARO.ANM's DISPAROPISTOLA, 8 directions, 2 frames in 4 ticks. */
export const PISTOL_FLASH: ShotEffect = { anim: 'DISPARO', sequence: 'DISPAROPISTOLA', ticks: 4 }

/** Where a shot misses: DISPFALL.ANM's ANDAR, 1 direction, 4 frames in 8 ticks. */
export const MISS_DUST: ShotEffect = { anim: 'DISPFALL', sequence: 'ANDAR', ticks: 8 }

/**
 * The muzzle flash of a submachine gun: DISPARO.ANM's DISPAROMETRALLETA, 8 directions, 3 frames in
 * 4 ticks. The driver's comes out of the hot spot of his DISPARAMETRALLETA (FUN_00427bd0).
 */
export const SMG_FLASH: ShotEffect = { anim: 'DISPARO', sequence: 'DISPAROMETRALLETA', ticks: 4 }

/**
 * The pistol's shot (FUN_005d2c70, FUN_005d2e80): an impact of type 0 and power 40, a noise of
 * type 3 and code PIPA, its sound and the dust where it misses; it reaches 300 (`0x6dceb4`).
 */
export const PISTOL_RANGE = 300

/** The noise of a shot that hits nobody, where it ends (FUN_005cff80). */
export const PING: NoiseMade = { kind: NOISE.danger, code: 'PING' }

export const PISTOL_SHOT: WeaponShot = {
  range: PISTOL_RANGE,
  impact: { type: 0, power: 40 },
  ping: true,
  noise: { kind: NOISE.danger, code: 'PIPA' },
  sound: PISTOL_SOUND,
  missEffect: { anim: MISS_DUST.anim, sequence: MISS_DUST.sequence },
}

/**
 * The sniper's rifle with its sight (FUN_005d3070 at an element, FUN_005d3280 at a point;
 * docs/motor/mirilla.md §1.4): an impact of type 0 and power 100, reaching 1000 (`0x6de728`). Its
 * noise, MIRI, is not in the table of radii, so FUN_005d8ff0 drops it: nobody hears the shot, only
 * the PING where it misses.
 */
export const SCOPE_SHOT: WeaponShot = {
  range: 1000,
  impact: { type: 0, power: 100 },
  ping: true,
  noise: null,
  sound: SCOPE_SOUND,
  missEffect: { anim: MISS_DUST.anim, sequence: MISS_DUST.sequence },
}

/**
 * A soldier's rifle at an element (FUN_005d24b0): an impact of type 0 and power 30, a noise of
 * type 3 and code FUSL, its sound and the dust where it misses (without the PING), and no range:
 * the vision is its range (`aimShot` with `sees`).
 */
export const RIFLE_SHOT: WeaponShot = {
  range: null,
  impact: { type: 0, power: 30 },
  ping: false,
  noise: { kind: NOISE.danger, code: 'FUSL' },
  sound: RIFLE_SOUND,
  missEffect: { anim: MISS_DUST.anim, sequence: MISS_DUST.sequence },
}

/** A soldier's pistol (FUN_005d2110): the rifle's shot with PIPA. */
export const SOLDIER_PISTOL_SHOT: WeaponShot = {
  ...RIFLE_SHOT,
  noise: { kind: NOISE.danger, code: 'PIPA' },
  sound: PISTOL_SOUND,
}

/** The power of a soldier's submachine gun bullet's dust (FUN_005d2850, `+0x2c` = 30). */
export const BULLET_POWER = 30
/** The power of a commando's submachine gun bullet's dust (FUN_005d1a00, `+0x2c` = 100). */
export const COMMANDO_BULLET_POWER = 100
/** The dust's collision volume (FUN_005d01a0): a cylinder 5 round and 5 high. */
export const PUFF_RADIUS = 5

/**
 * The commandos' submachine gun (the table of weapons at `0x7501e0`, record 3): it reaches 400
 * (`0x6f7c28`, FUN_005d0ec0 / FUN_005d0f00); 10 ticks of cooling down after a burst (`+0x2c`);
 * its burst is 5 bullets (`+0x78`) over 20° (`0x6dcf1c`), one a tick (FUN_005cfdf0, FUN_005d4100).
 */
export const SMG = {
  RANGE: 400,
  COOLDOWN: 10,
  ROUNDS: 5,
  SPREAD: 20,
} as const

/** FUN_005cfb20(0, 0): where a shot leaves from or aims at, its place with `z` + its height. */
export function shotPoint(b: ShotBody): Vec3 {
  return [b.x, b.y, b.z + b.height]
}

/** The 3D distance between two points. */
export function distance3(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
}

/** The point at the fraction `t` of the segment a–b. */
export function along(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/**
 * FUN_005cf680: farther than `range` from `from`, `to` is brought back to `range` along the same
 * line (`clamped`). Otherwise it is left as it is.
 */
export function clampToRange(from: Vec3, to: Vec3, range: number): { to: Vec3; clamped: boolean } {
  const d = distance3(from, to)
  if (d <= range) return { to, clamped: false }
  return { to: along(from, to, range / d), clamped: true }
}

/**
 * The line of a shot (FUN_005d04d0), from `from` to `to` in 3D: whether it gets there free, and
 * the fraction of it up to the first thing it runs into (1 when free).
 * 1. The SEC (FUN_006149e0): from the sector of `from` (`fromSector`, or the one under it), sector
 *    by sector through the edge each one is left by. It stops at an edge with no neighbour, at a
 *    neighbour with the occluder flag (0x10) and where the ground rises above the line: at each
 *    edge, the height of the two sectors' planes at the crossing against the line's. Whether a
 *    sector can be walked on, or is water, does not matter. OURS: the extra test of FUN_00611840,
 *    for sectors with the bits 0x10000 or 2, is not made (no sector of the two maps has them).
 * 2. The CHOQ (FUN_0061f140, FUN_006206b0): the first trunk along it.
 * The characters do not stop it (INFERRED: the pistol passes nothing to find them).
 */
export function shotLine(
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  from: Vec3,
  to: Vec3,
  fromSector: number,
): { clear: boolean; t: number } {
  let t = sectorLine(mesh, from, to, fromSector)
  const trunk = obstacles?.segmentFirstHit(from, to) ?? null
  if (trunk !== null && trunk < t) t = trunk
  return { clear: t >= 1, t: Math.min(1, t) }
}

/** Part 1 of `shotLine`: the fraction where the SEC stops the line, or 1. */
function sectorLine(mesh: NavMesh, from: Vec3, to: Vec3, fromSector: number): number {
  let index = fromSector >= 0 ? fromSector : locate(mesh, from[0], from[1], from[2])
  if (index < 0) return 1
  const a: [number, number] = [from[0], from[1]]
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  if (Math.hypot(dx, dy) < 1e-9) return 1
  let t = 0
  for (let guard = 0; guard <= mesh.sectors.length; guard++) {
    const sector = mesh.sectors[index]!
    if (containsPoint(sector.points, to[0], to[1])) return 1
    const exit = exitEdge(sector, a, dx, dy)
    t = Math.max(t, exit.t)
    if (t >= 1 || exit.edge < 0) return 1
    const next = sector.neighbours[exit.edge]!
    if (next < 0) return t
    const behind = mesh.sectors[next]!
    if (sectorVisionFlags(behind) & OCCLUDER) return t
    const x = from[0] + dx * t
    const y = from[1] + dy * t
    const ground = Math.max(sectorZ(sector, x, y), sectorZ(behind, x, y))
    if (ground > from[2] + dz * t) return t
    index = next
  }
  return t
}

/**
 * Why a weapon cannot shoot there now (FUN_00426cf0, the pistol's FUN_005d0cc0 / FUN_005d0d00 →
 * FUN_005d09a0 / FUN_005d0b60): farther than its range (+ 0.1) in 3D, or no free line. Null: it
 * can.
 */
export function shotBlocked(
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  from: Vec3,
  to: Vec3,
  fromSector: number,
  range: number,
): 'range' | 'line' | null {
  if (distance3(from, to) > range + 0.1) return 'range'
  return shotLine(mesh, obstacles, from, to, fromSector).clear ? null : 'line'
}

/**
 * A weapon's record (FUN_005d2c70 at an element, FUN_005d2e80 at a point): from `from` to `to`,
 * the element `target` reached unless the line is cut short (the end moved to where it stops)
 * or it is out of range (the end brought back to the range). A shot at a point (`target` null)
 * reaches nobody: it does not look for elements along the line.
 *
 * A soldier's (FUN_005d24b0, FUN_005d2110) passes `sees`, whether it sees the element in this
 * tick (FUN_005cf5f0, its vision's list): seeing it, it reaches it; not seeing it, the line cuts
 * the end short where it runs into something (FUN_005cf640) and it reaches nobody.
 */
export function aimShot(
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  weapon: WeaponShot,
  shooter: { id: string; sector: number },
  from: Vec3,
  to: Vec3,
  target: string | null,
  sees?: boolean,
): ShotRecord {
  let hit = target
  let end = to
  if (sees === undefined || !sees) {
    const line = shotLine(mesh, obstacles, from, end, shooter.sector)
    if (!line.clear) end = along(from, end, line.t)
    if (!line.clear || sees === false) hit = null
  }
  const ranged = weapon.range === null ? null : clampToRange(from, end, weapon.range)
  if (ranged?.clamped) {
    end = ranged.to
    hit = null
  }
  return {
    shooter: shooter.id,
    from,
    to: end,
    hit,
    impact: { ...weapon.impact },
    ping: weapon.ping,
    noise: weapon.noise && { ...weapon.noise },
    sound: weapon.sound,
    missEffect: hit === null ? weapon.missEffect : null,
    puff: null,
  }
}

/**
 * A bullet of a soldier's submachine gun (FUN_004fd660 → FUN_005d2850): its end `distance` away
 * along `angle` plus the jitter, at the height `z` (the target's feet, `+0x10`, or the point's),
 * cut short by the line (SEC and CHOQ) with no element looked for. The line is tested up to
 * `height` over the end (the target's `.VOLCOLISION .H`, 0 for a point) and, cut, the end goes
 * back along the line to its feet by the same fraction: the dust rises there. No element, no power, no noise nor sound (MET0 goes once a burst): the miss
 * and its dust, which hits the first ally that touches it with BULLET_POWER (side 2, once).
 */
export function bulletShot(
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  shooter: { id: string; sector: number },
  from: Vec3,
  angle: number,
  distance: number,
  jitter: readonly [number, number],
  z: number,
  height = 0,
): ShotRecord {
  const rad = (angle * Math.PI) / 180
  const x = from[0] + Math.cos(rad) * distance + jitter[0]
  const y = from[1] + Math.sin(rad) * distance + jitter[1]
  let end: Vec3 = [x, y, z]
  const line = shotLine(mesh, obstacles, from, [x, y, z + height], shooter.sector)
  if (!line.clear) end = along(from, end, line.t)
  return {
    shooter: shooter.id,
    from,
    to: end,
    hit: null,
    impact: { type: 0, power: 0 },
    ping: false,
    noise: null,
    sound: null,
    missEffect: { anim: MISS_DUST.anim, sequence: MISS_DUST.sequence },
    puff: { power: BULLET_POWER, type: 0, side: 2, once: true, from: shooter.id },
  }
}

/**
 * A bullet of a commando's submachine gun (FUN_005d4100 → FUN_005d4080, type 2 → FUN_005d1a00,
 * with a height of 0): from its shot point to `end`, cut short by the line (SEC and CHOQ) with no element looked for.
 * No element, no impact, no sound (the burst's MET0 is): the noise MET1 (type 3), the miss and its
 * dust, which hits the first one that touches it, of any side, with COMMANDO_BULLET_POWER.
 */
export function commandoBullet(
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  shooter: { id: string; sector: number },
  from: Vec3,
  to: Vec3,
): ShotRecord {
  const line = shotLine(mesh, obstacles, from, to, shooter.sector)
  return {
    shooter: shooter.id,
    from,
    to: line.clear ? to : along(from, to, line.t),
    hit: null,
    impact: { type: 0, power: 0 },
    ping: false,
    noise: { kind: NOISE.danger, code: 'MET1' },
    sound: null,
    missEffect: { anim: MISS_DUST.anim, sequence: MISS_DUST.sequence },
    puff: { power: COMMANDO_BULLET_POWER, type: 0, side: null, once: true, from: shooter.id },
  }
}

/** How far the nest's bullets go with a commando at it (FUN_005d3c70 → FUN_005cf680(400)). */
export const NEST_BULLET_RANGE = 400
/** Its power, on the element it reaches and in its dust (FUN_005d3c70: `+0x28`, `+0x2c`). */
export const NEST_BULLET_POWER = 100

/** An element a bullet may run into along its line (the physics' list, FUN_005cf8b0). */
export interface LineBody {
  id: string
  x: number
  y: number
  z: number
  radius: number
  height: number
}

/**
 * The first of `bodies` the segment from `from` to `to` runs into, as a fraction of it: where it
 * enters the body's circle, with the line's height there within the body's (OURS: the game's
 * callback FUN_005cf8b0 asks each element of the box search, FUN_005d04d0, not read further; it
 * keeps the nearest). Null: none.
 */
export function firstAlong(
  from: Vec3,
  to: Vec3,
  bodies: readonly LineBody[],
): { id: string; t: number } | null {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const a = dx * dx + dy * dy
  if (a < 1e-9) return null
  let best: { id: string; t: number } | null = null
  for (const b of bodies) {
    const fx = from[0] - b.x
    const fy = from[1] - b.y
    const half = fx * dx + fy * dy
    const c = fx * fx + fy * fy - b.radius * b.radius
    const disc = half * half - a * c
    if (disc < 0) continue
    const root = Math.sqrt(disc)
    let t = (-half - root) / a
    if (t < 0) t = c <= 0 ? 0 : (-half + root) / a
    if (t < 0 || t > 1) continue
    const z = from[2] + dz * t
    if (z < b.z || z > b.z + b.height) continue
    if (!best || t < best.t) best = { id: b.id, t }
  }
  return best
}

/**
 * A bullet of the machine-gun nest with a commando at it (FUN_005d3c70, the "type 1" bullet):
 * from the nest's shot point to `to`, no farther than NEST_BULLET_RANGE, stopped by the SEC, the
 * CHOQ and the first element of `bodies` along the line (the world leaves out the commandos and
 * the nest). The element it reaches gets NEST_BULLET_POWER; missed, the dust of DISPFALL hits the
 * first German that touches it with as much, once, and it makes the noise PING (`+0x30` = 1). No
 * noise of the shot nor sound (the nest's MET1 loops).
 */
export function nestBullet(
  mesh: NavMesh,
  obstacles: ObstacleField | null,
  shooter: { id: string; sector: number },
  from: Vec3,
  to: Vec3,
  bodies: readonly LineBody[],
): ShotRecord {
  let end = clampToRange(from, to, NEST_BULLET_RANGE).to
  const line = shotLine(mesh, obstacles, from, end, shooter.sector)
  const body = firstAlong(from, end, bodies)
  let hit: string | null = null
  if (body && body.t <= line.t) {
    hit = body.id
    end = along(from, end, body.t)
  } else if (!line.clear) end = along(from, end, line.t)
  return {
    shooter: shooter.id,
    from,
    to: end,
    hit,
    impact: { type: 0, power: hit === null ? 0 : NEST_BULLET_POWER },
    ping: true,
    noise: null,
    sound: null,
    missEffect: { anim: MISS_DUST.anim, sequence: MISS_DUST.sequence },
    puff: { power: NEST_BULLET_POWER, type: 0, side: 1, once: true, from: shooter.id },
  }
}

/** What a shot does to the world: the world carries it out (`resolveShot`). */
export interface ShotSink {
  /** MSGA_IMPACTO to the element (FUN_00587990). */
  impact(target: string, impact: { type: number; power: number; from: string }): void
  /** An effect played once at a point (FUN_005d1380), its dust hitting with `puff` if any. */
  effect(anim: string, sequence: string, at: Vec3, puff: Puff | null): void
  /** A sound played once (FUN_005d8520). */
  sound(sound: PlayedSound): void
  /**
   * A noise for the ears (FUN_005da150): the shot's, in the shooter's sector (`muzzle`), or its
   * PING, in the sector where it ends (`end`).
   */
  noise?(noise: Omit<Noise, 'sector'>, where: 'muzzle' | 'end'): void
}

/**
 * FUN_005d18b0, the steps the port carries out:
 * 1. with an element and a power, MSGA_IMPACTO to it; without one, if it makes it, the noise PING
 *    at the end;
 * 2. missed, the effect at the end (the dust of DISPFALL and its sparks), which hits the first
 *    one that touches it with the record's `+0x2c` (a submachine gun's bullet);
 * 3. the noise of the shot at the origin (FUN_005da150);
 * 4. its sound at the origin.
 */
export function resolveShot(sink: ShotSink, record: ShotRecord): void {
  if (record.hit !== null && record.impact.power !== 0)
    sink.impact(record.hit, { ...record.impact, from: record.shooter })
  else if (record.ping) sink.noise?.({ ...PING, by: record.shooter, at: record.to }, 'end')
  if (record.hit === null && record.missEffect)
    sink.effect(record.missEffect.anim, record.missEffect.sequence, record.to, record.puff)
  if (record.noise) sink.noise?.({ ...record.noise, by: record.shooter, at: record.from }, 'muzzle')
  if (record.sound) sink.sound({ ...record.sound, at: [record.from[0], record.from[1]] })
}
