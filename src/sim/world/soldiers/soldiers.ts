// The soldiers' brains, the patrols and the weapons (docs/motor/soldados.md,
// docs/motor/patrullas-reaccion.md): what brain.ts, squadBrain.ts and soldierGun.ts ask of the World.

import {
  type BrainHost,
  perceive,
  type Seen,
  type Spot,
  stepBrain,
  whereIsTarget,
} from '../../brain'
import { ARRIVED_DISTANCE } from '../../constants'
import { segmentWalkable } from '../../nav/navMesh'
import { addNoise, addVoice, NOISE, noiseOf } from '../../noise'
import {
  aimShot,
  bulletShot,
  PISTOL_FLASH,
  resolveShot,
  RIFLE_SHOT,
  shotPoint,
  SMG_FLASH,
  SOLDIER_PISTOL_SHOT,
  type Vec3,
} from '../../shot'
import { classify, FL, type SightTarget } from '../../sight'
import { GUN_SEQ, type GunHost, type GunState, WEAPON } from '../../soldierGun'
import { SMG_SOUND } from '../../sound'
import { type SquadHost, stepSquad } from '../../squadBrain'
import { footprintNews } from '../../watch'
import { inPhysics, touching } from '../bodies'
import { meshOf } from '../ground'
import { shotSink } from '../impacts/shots'
import type { Sim } from '../internals'
import { setSequence } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import { walkTo } from '../walking/route'

/**
 * The soldiers' brains take what they have seen in this tick and heard in the last one
 * (`perceive`), and have their tick.
 */
export function stepBrains(w: Sim, byId: ReadonlyMap<string, SightTarget>): void {
  const host = brainHost(w)
  for (const u of w.units) {
    if (u.death || !u.brain) continue
    const seen: Seen[] = (u.sight?.seen ?? []).flatMap((id) => {
      const target = byId.get(id)
      if (!target) return []
      const print = target.flags & FL.FOOTPRINT ? w.trail.find((p) => p.id === id) : undefined
      // AcVigilar hands the brain only the footprints its table lets through (FUN_0050e230).
      if (print && u.watch && !footprintNews(u.watch, print)) return []
      return [{ target, kind: classify(target), unit: w.unit(id), print }]
    })
    perceive(u.brain, u, seen, u.heard ?? [], host)
    stepBrain(u.brain, u, host)
  }
}

/** What the brains ask of the world. */
function brainHost(w: Sim): BrainHost {
  return {
    face: (u, angle) => w.order({ type: 'face', unit: u.id, angle }),
    stop: (u) => w.order({ type: 'stop', unit: u.id }),
    walkTo: (u, x, y, speed) => {
      const straight = Math.hypot(x - u.x, y - u.y)
      if (straight < ARRIVED_DISTANCE) {
        endOrder(u)
        return 'there'
      }
      u.turnTo = null
      walkTo(w, u, x, y, speed >= RUN_FROM, speed)
      if (u.path.length === 0) return 'none'
      if (pathLength(u) <= straight * MAX_DETOUR) return 'walking'
      endOrder(u)
      return 'none'
    },
    goTo: (u, x, y) => w.order({ type: 'moveTo', unit: u.id, x, y, run: false, direct: true }),
    patrolPoint: (u) => u.behaviour?.nextPoint?.() ?? null,
    onSnow: (u) => ((w.mesh.sectors[u.sector]?.typeId ?? 0) & 2) !== 0,
    targetOf: (id) => targetOf(w, id),
    touches: (u, id) => {
      const other = w.unit(id)
      return !!other && inPhysics(other) && touching(u, other)
    },
    sound: (u, effect) => shout(w, u, effect),
  }
}

/** AcBuscador (FUN_004e00b0): from this speed up it asks for CORRE. */
const RUN_FROM = 3
/**
 * AcBuscador: a route longer than this many times the straight line is no route. (INFERRED: what
 * the follower answers, `+0x5c`, is the route's length; OURS: along the funnel's points.)
 */
const MAX_DETOUR = 20

function pathLength(u: Unit): number {
  let [x, y] = [u.x, u.y]
  let length = 0
  for (const [px, py] of u.path) {
    length += Math.hypot(px - x, py - y)
    x = px
    y = py
  }
  return length
}

/**
 * MSGA_DONDE_ESTA_TU_OBJETIVO to a character or an object: a soldier's brain (`whereIsTarget`); the
 * nest's gunner, where it last saw its target or a body (FUN_00511550), also when it is the nest
 * that is asked (FUN_00514320 hands it on to who sits at it); the boat's acclancha (FUN_004f81c0;
 * OURS: its target, not the last one it saw). Nobody else says anything: not the commandos nor, for
 * now, the patrols (SOL-04).
 */
function targetOf(w: Sim, id: string): Spot | null {
  const nest = w.object(id)
  const asked = w.unit(nest ? (nest.craft?.occupants[0] ?? '') : id)
  if (!asked || asked.death) return null
  if (asked.brain) return whereIsTarget(asked.brain)
  const at = asked.gunner ? asked.gunner.seen : asked.crew?.target ? asked.crew.aim : null
  return at && { x: at[0], y: at[1], z: at[2], sector: -1 }
}

/** FUN_005da680: a soldier's voice or sound, and its noise if it makes one. */
function shout(w: Sim, u: Unit, effect: string): void {
  addVoice(w.noises, u, effect)
  w.sounds.push({ effect, volume: 0.75, at: [u.x, u.y] })
}

/** The patrols act on what their members have seen (`stepSquad`). */
export function stepSquads(w: Sim, byId: ReadonlyMap<string, SightTarget>): void {
  const host = squadHost(w, byId)
  for (const u of w.units) if (u.behaviour?.squad) stepSquad(u.behaviour.squad, host)
}

/** AcpAndar runs (CORRE) faster than this (the float 2.8 at 0x6f0254). */
const RUN_ABOVE = 2.8
/** A route this many times as long as the straight way is too far (FUN_0053f250). */
const FAR_FACTOR = 10

/** What the patrols ask of the world. */
function squadHost(w: Sim, byId: ReadonlyMap<string, SightTarget>): SquadHost {
  return {
    unit: (id) => w.unit(id),
    sees: (u) =>
      (u.death ? [] : (u.sight?.seen ?? [])).flatMap((id) => {
        const target = byId.get(id)
        return target ? [target] : []
      }),
    stop: (u) => w.order({ type: 'stop', unit: u.id }),
    face: (u, angle) => w.order({ type: 'face', unit: u.id, angle }),
    walk: (u, [x, y], direct, speed, again) => {
      const run = speed > RUN_ABOVE
      if (direct || segmentWalkable(meshOf(w, u), [u.x, u.y], [x, y], u.z)) {
        w.order({ type: 'moveTo', unit: u.id, x, y, run, speed, direct: true })
        return 'walking'
      }
      if (again && u.path.length === 0) return 'none'
      if (again && u.route) return 'walking'
      u.turnTo = null
      walkTo(w, u, x, y, run, speed)
      if (u.path.length === 0) return 'none'
      const straight = Math.hypot(x - u.x, y - u.y)
      return pathLength(u) > FAR_FACTOR * straight ? 'far' : 'walking'
    },
    sound: (u, effect) => shout(w, u, effect),
  }
}

/** What a soldier's weapon asks of the world. */
export function gunHost(w: Sim, u: Unit): GunHost {
  const gun = u.gun!
  return {
    from: shotPoint(u),
    pose: (name) => {
      if (name === null) {
        if (u.pose?.name === GUN_SEQ.draw || u.pose?.name === GUN_SEQ.fire) u.pose = null
        return
      }
      if (!u.sequences[name] || u.hurt > 0) return
      u.pose = { name, speed: 1 }
      setSequence(u, name)
    },
    aimPoint: (target) => {
      const t = w.unit(target)
      return t && t.holder === null ? shotPoint(t) : null
    },
    shoot: (to, target) => soldierShot(w, u, gun, to, target),
    burstSound: () => {
      // FUN_004fd270: the noise MET0 and its sound, once a burst.
      addNoise(w.noises, noiseOf(u, { kind: NOISE.danger, code: 'MET0' }))
      w.sounds.push({ ...SMG_SOUND, at: [u.x, u.y] })
    },
    bullet: (angle, distance, jitter, to, target) => {
      // At an element, its feet (`+0x10`) and its height; at a point, its height and 0.
      const t = target === null ? undefined : w.unit(target)
      const [z, height] = t ? [t.z, t.height] : [to[2], 0]
      const record = bulletShot(
        w.mesh,
        w.obstacles,
        u,
        shotPoint(u),
        angle,
        distance,
        jitter,
        z,
        height,
      )
      muzzleFlash(w, u, SMG_FLASH)
      resolveShot(shotSink(w), record)
    },
    hold: (angle) => {
      endOrder(u)
      u.held = true
      u.turnTo = ((angle % 360) + 360) % 360
    },
  }
}

/**
 * One shot of a soldier's rifle or pistol at the element (FUN_005d24b0, FUN_005d2110) or at the
 * point (FUN_005d2670, FUN_005d22d0): it reaches the element only if its vision sees it in this
 * tick (`aimShot` with `sees`). Its muzzle flash (OURS: the pistol's, DISPAROPISTOLA, for both)
 * on the hot spot of its DISPARAR.
 */
function soldierShot(w: Sim, u: Unit, gun: GunState, to: Vec3, target: string | null): void {
  const weapon = gun.weapon === WEAPON.pistol ? SOLDIER_PISTOL_SHOT : RIFLE_SHOT
  const sees = target !== null && (u.sight?.seen.includes(target) ?? false)
  const record = aimShot(w.mesh, w.obstacles, weapon, u, shotPoint(u), to, target, sees)
  muzzleFlash(w, u, PISTOL_FLASH)
  resolveShot(shotSink(w), record)
  w.lastShot = {
    tick: w.tick,
    shooter: u.id,
    target,
    outcome: record.hit === null ? 'miss' : 'hit',
  }
}

/** A soldier's muzzle flash, on the hot spot of its DISPARAR. */
function muzzleFlash(
  w: Sim,
  u: Unit,
  flash: { anim: string; sequence: string; ticks: number },
): void {
  w.flashes.push({
    id: `${u.id}:${flash.sequence}:${w.tick}`,
    anim: flash.anim,
    sequence: flash.sequence,
    x: u.x,
    y: u.y,
    z: u.z,
    angle: u.angle,
    tick: w.tick,
    ticks: flash.ticks,
    shooter: u.id,
    muzzle: GUN_SEQ.fire,
  })
}
