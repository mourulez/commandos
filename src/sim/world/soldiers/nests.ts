// The machine-gun nests (docs/motor/nido.md): what the gunner's brain (gunner.ts) and the nest
// (nest.ts) ask of the World.

import { CUSTODY, inCustody } from '../../custody'
import {
  type GunnerHost,
  type GunnerSeen,
  gunnerSees,
  type GunnerState,
  stepGunner,
} from '../../gunner'
import {
  NEST_FLASH,
  NEST_SEQ,
  NEST_STATE,
  nestAim,
  nestFire,
  type NestHost,
  type NestState,
  stepNest,
} from '../../nest'
import { addVoice, holdNoise, NOISE, noiseOf } from '../../noise'
import { lying, playObject, type WorldObject } from '../../objects'
import { bulletShot, type LineBody, nestBullet, resolveShot, shotPoint } from '../../shot'
import { FL, type SightTarget } from '../../sight'
import { fireAt, fireOff } from '../../soldierGun'
import { NEST_SOUND } from '../../sound'
import { setHead } from '../../vision'
import { fixWatch, watchOn } from '../../watch'
import { normalizeAngle } from '../angles'
import { inPhysics } from '../bodies'
import { shotSink } from '../impacts/shots'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { board, craftOf } from '../vehicles/boarding'
import { exitPoint, leaveCraft } from '../vehicles/exits'
import { drivable } from '../vehicles/hulls'

/** The nests' gunners take what they have seen and have their tick (acMetrallero). */
export function stepGunners(
  w: Sim,
  byId: ReadonlyMap<string, SightTarget>,
  turn: (id: string, angle: number, charisma: number) => void,
): void {
  for (const u of w.units) {
    if (!u.gunner || u.death) continue
    const gunner = gunnerHost(w, u, u.gunner, turn)
    gunnerSees(u.gunner, gunnerSeen(w, u, byId), gunner)
    stepGunner(u.gunner, gunner)
  }
}

/**
 * What the gunner's vision hands its acMetrallero in this tick (MSGA_VISTA_ELEMENTOVISIBLE): the
 * live commandos and the bodies, with what each moved in its last tick.
 */
function gunnerSeen(w: Sim, u: Unit, byId: ReadonlyMap<string, SightTarget>): GunnerSeen[] {
  return (u.sight?.seen ?? []).flatMap((id): GunnerSeen[] => {
    const t = byId.get(id)
    if (!t) return []
    const body = (t.flags & (FL.DEAD_GERMAN | FL.DEAD_ALLY)) !== 0
    if (!body && (t.flags & FL.ALLY) === 0) return []
    const [dx, dy] = w.moves.get(id) ?? [0, 0]
    const custody = w.unit(id)?.custody
    return [
      {
        id,
        x: t.x,
        y: t.y,
        z: t.z,
        kind: body ? 'body' : 'enemy',
        dying: false,
        detained: !!custody && inCustody(custody),
        hostile: custody?.mode === CUSTODY.hostile,
        step: [dx, dy, 0],
      },
    ]
  })
}

/** What a gunner's acMetrallero asks of the world. */
function gunnerHost(
  w: Sim,
  u: Unit,
  g: GunnerState,
  turn: (id: string, angle: number, charisma: number) => void,
): GunnerHost {
  const o = w.object(g.nest)
  return {
    x: u.x,
    y: u.y,
    z: u.z,
    angle: u.angle,
    inNest: u.aboard?.craft === g.nest,
    nest: o ? [o.x, o.y, o.z] : [u.x, u.y, u.z],
    targetState: (id) => {
      const t = w.unit(id)
      return {
        gone: !t || t.death !== null || t.holder !== null || inCustody(t.custody),
        hostile: t?.custody.mode === CUSTODY.hostile,
        moved: w.moves.has(id),
      }
    },
    aim: (point, step) => {
      if (o?.nest) nestAim(o.nest, point, step)
    },
    fire: () => {
      if (o?.nest) nestFire(o.nest)
    },
    turnNest: (angle) => turn(g.nest, angle, g.charisma),
    getOut: () => {
      const aboard = u.aboard
      const craft = aboard && craftOf(w, aboard)
      if (!aboard || !craft) return
      const place = exitPoint(w, u, aboard, craft, false)
      if (place) leaveCraft(w, u, aboard, false, place)
    },
    getIn: () => {
      const c = o?.craft
      if (!o || !c || u.aboard || c.occupants[0] !== null || !drivable(o)) return
      board(w, u, o, c)
    },
    face: (angle) => w.order({ type: 'face', unit: u.id, angle: normalizeAngle(angle) }),
    rifle: (point) => {
      if (!u.gun) return
      if (point) fireAt(u.gun, point)
      else fireOff(u.gun)
    },
    head: (angle) => {
      if (u.vision) setHead(u.vision, angle, g.charisma)
    },
    fixWatch: (id, at) => {
      if (u.watch) fixWatch(u.watch, id, [at[0], at[1], at[2]])
    },
    watchOn: () => {
      if (u.watch) watchOn(u.watch)
    },
    sound: (effect) => {
      addVoice(w.noises, u, effect)
      w.sounds.push({ effect, volume: 0.75, at: [u.x, u.y] })
    },
  }
}

/**
 * ClassAcNidoMetralleta's tick (`stepNest`): whoever sits at it is allied or not
 * (MSGA_PREGUNTA_BANDO); its motor (MotorObjeto `.FIJO`) turns it at once, at the end of the
 * tick, to the angle asked with the most charisma (INFERRED: MSGO_MOTOR_SETANG on a fixed motor
 * is not read); its flashes come out of the hot spot of its
 * DISPARA; its bullets are a soldier's (`bulletShot`, FUN_005d2850, with no jitter) or, with a
 * commando at it, its own (`nestBullet`, FUN_005d3c70). OURS: RAFAGANIDO, one frame, is shown
 * again on every bullet of the burst, as the burst's light.
 */
export function stepNestOf(
  w: Sim,
  o: WorldObject,
  n: NestState,
  turn: (id: string, angle: number, charisma: number) => void,
): void {
  const id = o.craft?.occupants[0]
  const gunner = id ? w.unit(id) : undefined
  const allied = gunner?.side === 2
  const flash = (sequence: string, ticks: number) =>
    w.flashes.push({
      id: `${o.id}:${sequence}:${w.tick}`,
      anim: 'DISPARO',
      sequence,
      x: o.x,
      y: o.y,
      z: o.z,
      angle: o.angle,
      tick: w.tick,
      ticks,
      shooter: o.id,
      muzzle: NEST_SEQ.fire,
    })
  if (n.state === NEST_STATE.firing && n.burstCount < n.burst) flash(NEST_FLASH.burst, 1)
  const host: NestHost = {
    x: o.x,
    y: o.y,
    z: o.z,
    angle: o.angle,
    allied,
    turn: (angle) => turn(o.id, angle, n.charisma),
    sequence: (name) => {
      if (o.sequence !== name) playObject(o, name, 1)
    },
    flash: (name) => flash(name, name === NEST_FLASH.tail ? 2 : 1),
    sound: (on) => {
      o.sound = on ? NEST_SOUND : null
    },
    bullet: (to) => {
      const from = shotPoint(o)
      const shooter = { id: o.id, sector: o.sector }
      const record = allied
        ? nestBullet(w.mesh, w.obstacles, shooter, from, to, lineBodies(w, o))
        : bulletShot(
            w.mesh,
            w.obstacles,
            shooter,
            from,
            o.angle,
            Math.hypot(to[0] - o.x, to[1] - o.y),
            [0, 0],
            to[2],
          )
      resolveShot(shotSink(w), record)
    },
  }
  stepNest(n, host)
}

/**
 * The nests' MET1, on while their burst sounds (FUN_00514e80 starts and stops both at once; the
 * record is the constructor's, FUN_00514a80: kind 3).
 */
export function holdNestNoises(w: Sim): void {
  for (const o of w.objects)
    if (o.nest)
      holdNoise(
        w.lastingNoises,
        noiseOf(o, { kind: NOISE.danger, code: 'MET1' }),
        !o.removed && o.sound !== null,
      )
}

/**
 * What a commando's bullet from a nest may run into (FUN_005cf8b0): the physics' list but the
 * commandos (side 2), the nest itself and what sits at it: the characters (`inPhysics`), the
 * barrels and bombs, the vehicles and the other nests, each as its cylinder.
 */
function lineBodies(w: Sim, nest: WorldObject): LineBody[] {
  const bodies: LineBody[] = []
  for (const u of w.units) if (u.side !== 2 && inPhysics(u)) bodies.push(u)
  for (const o of w.objects) {
    if (o === nest || !lying(o) || o.removed) continue
    if (o.kind === 'barrel' || o.kind === 'bomb' || o.kind === 'nest' || o.wreck)
      bodies.push({ id: o.id, x: o.x, y: o.y, z: o.z, radius: o.radius, height: o.height })
  }
  return bodies
}

/**
 * Whether this commando sits at a machine-gun nest's gun: a tap on the map is its
 * MSGA_TORRETA_APUNTA (`aboardOrder`), not a point to walk to.
 */
export function atGun(w: Sim, unitId: string): boolean {
  const u = w.unit(unitId)
  const aboard = u?.aboard
  if (!u?.kit || u.death || !aboard?.pilot) return false
  return w.object(aboard.craft)?.nest != null
}
