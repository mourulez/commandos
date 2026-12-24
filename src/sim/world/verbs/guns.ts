// The commandos' pistol, the sniper's rifle and the submachine gun (ClassAUDisparar,
// docs/motor/disparo.md, docs/motor/mirilla.md): drawing, aiming, firing and putting them away.

import { armBurst, burstBullet } from '../../burst'
import { footprintSeed } from '../../footprints'
import { holdNoise, NOISE, noiseOf } from '../../noise'
import { type Body, lying, type WorldObject } from '../../objects'
import {
  aimShot,
  commandoBullet,
  PISTOL_FLASH,
  PISTOL_RANGE,
  PISTOL_SHOT,
  resolveShot,
  SCOPE_SHOT,
  shotBlocked,
  type ShotEffect,
  shotPoint,
  SMG,
  SMG_FLASH,
  type Vec3,
  type WeaponShot,
} from '../../shot'
import { SMG_SOUND } from '../../sound'
import { type Burst, endVerbAction, type VerbAction, type VerbTarget } from '../../verbAction'
import { spend, spendRounds, type VerbId } from '../../verbs'
import { say } from '../actions'
import { angleTo, wrap180 } from '../angles'
import { groundPoint } from '../ground'
import { shotSink } from '../impacts/shots'
import type { Sim } from '../internals'
import { clearCrouch, playOnce, requestPose, SEQ, sequenceTicks, setHeight } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import { aimableObject, aimableUnit } from './aimable'
import type { VerbMechanic } from './mechanic'

/**
 * ClassAUDisparar's states (`+0x28`): 0 without the weapon, 1 with it out, 2 aiming, 3 cooling
 * down, 5 the submachine gun's burst. (4, the delayed shot of the grenade, is not used yet.)
 */
export const GUN_STATE = { none: 0, out: 1, aiming: 2, cooling: 3, burst: 5 } as const

/**
 * The pistol of ClassAUDisparar (docs/motor/disparo.md): it reaches 300 (`0x6dceb4`); its impact
 * is of type 0 and 40 of power (FUN_005d2c70); 1 tick of cooling down (`+0x2c` of the table); it
 * shoots facing its aim within 5° (`0x6dcc38`), or after waiting 4 ticks for the turn.
 */
export const PISTOL = {
  RANGE: PISTOL_RANGE,
  POWER: PISTOL_SHOT.impact.power,
  IMPACT_TYPE: PISTOL_SHOT.impact.type,
  COOLDOWN: 1,
  AIM_TOLERANCE: 5,
  AIM_WAIT: 4,
} as const

/** The commandos' weapons the port fires: their verbs. */
export type GunVerb = 'PISTOLA' | 'MIRILLA' | 'METRALLETA'

export const isGunVerb = (verb: VerbId): verb is GunVerb => verb in GUNS

/**
 * What changes from one weapon to another in ClassAUDisparar (the table of weapons at
 * `0x7501e0`, `+0x30` its index): how far it reaches (the test of FUN_00426cf0), the ticks of
 * cooling down (`+0x2c`), its sequences to draw, aim and fire, its muzzle flash (null: none,
 * FUN_00427bd0 only asks for the indices 1 and 3) and its shot (null: the submachine gun's burst).
 */
export interface GunDef {
  range: number
  cooldown: number
  draw: string
  aim: string
  fire: string
  flash: ShotEffect | null
  shot: WeaponShot | null
}

export const GUNS: Readonly<Record<GunVerb, GunDef>> = {
  PISTOLA: {
    range: PISTOL.RANGE,
    cooldown: PISTOL.COOLDOWN,
    draw: SEQ.drawPistol,
    aim: SEQ.aimPistol,
    fire: SEQ.firePistol,
    flash: PISTOL_FLASH,
    shot: PISTOL_SHOT,
  },
  MIRILLA: {
    range: 1000,
    cooldown: 10,
    draw: SEQ.drawScope,
    aim: SEQ.aimScope,
    fire: SEQ.fireScope,
    flash: null,
    shot: SCOPE_SHOT,
  },
  METRALLETA: {
    range: SMG.RANGE,
    cooldown: SMG.COOLDOWN,
    draw: SEQ.drawSmg,
    aim: SEQ.aimSmg,
    fire: SEQ.fireSmg,
    flash: SMG_FLASH,
    shot: null,
  },
}

/**
 * ClassAUDisparar's start (method 12, FUN_00426040), when its verb is touched: the walk stops
 * (INFERRED: the action takes the motor with its `.CARISMA`), it asks for the weapon's
 * DESENFUNDA… (speed 1, once) and counts as many ticks as it lasts (`+0x104`), says NM and has
 * the weapon out (state 1). The action lasts until something cancels it (`hold`). A target
 * given with it (OURS: the engine only sends one with the weapon out) is aimed at at once.
 *
 * Every DESENFUNDA… and DISPARA… is asked for standing (`clearCrouch`): drawing it gets a crouched
 * one up for good. Then the rifle halves his height (`setHeight`).
 */
function startGun(w: Sim, u: Unit, action: VerbAction): void {
  const gun = GUNS[action.verb as GunVerb]
  endOrder(u)
  u.turnTo = null
  action.phase = 'hold'
  action.state = GUN_STATE.out
  action.weapon = {
    drawing: sequenceTicks(u, gun.draw),
    cooldown: 0,
    shot: null,
    point: null,
    burst: null,
  }
  clearCrouch(u)
  playOnce(u, gun.draw)
  setHeight(u)
  say(w, u, 'NM')
  if (action.target) aimGun(w, u, action, action.target)
}

/**
 * A tap on the map with the weapon out (its method 4, FUN_00427800): on a character or an object
 * that the weapons' cursors find (aimable.ts; a commando too), it aims at that element
 * (FUN_00427200: the pistol's type 1, the rifle's 3, the submachine gun's 9); anywhere else, at the point on
 * the ground (FUN_004272f0: 2, 4, 10). OURS: its own body is a point. Aiming (FUN_004262f0): the
 * angle to it (`+0xe8`), the turn asked for (MSGO_MOTOR_SETANG, at most 45° a tick), 4 ticks of
 * waiting for it (`+0xec`) and, unless it is cooling down, the shot pending and state 2. Cooling
 * down, the tap only turns it: that shot is lost. During the burst (state 5) the method is not
 * called: the tap does nothing.
 */
function aimGun(w: Sim, u: Unit, action: VerbAction, target: VerbTarget): void {
  const hold = action.weapon
  if (!hold || action.state === GUN_STATE.burst) return
  const { object, unit, point } = gunAim(w, u, target)
  const element: Body | null = object ?? unit
  const [x, y] = element ? [element.x, element.y] : [target.x, target.y]
  action.angle = angleTo(u, x, y)
  u.turnTo = action.angle
  action.ticks = PISTOL.AIM_WAIT
  if (action.state === GUN_STATE.cooling) return
  action.object = object?.id ?? null
  action.unit = unit?.id ?? null
  hold.shot = element ? 'element' : 'point'
  hold.point = point
  action.state = GUN_STATE.aiming
}

/**
 * What a tap with the weapon out aims at (`aimGun`): the object there or the character there, if
 * it can be aimed at (aimable.ts) and is not itself; or else the point on the ground.
 */
function gunAim(
  w: Sim,
  u: Unit,
  target: VerbTarget,
): { object: WorldObject | null; unit: Unit | null; point: [number, number, number] | null } {
  const o = target.object ? w.object(target.object) : undefined
  const object = o && aimableObject(o, w.units) ? o : null
  const s = !object && target.unit ? w.unit(target.unit) : undefined
  const unit = s && s !== u && aimableUnit(s) ? s : null
  const point = object || unit ? null : groundPoint(w, target.x, target.y, u.z)
  return { object, unit, point }
}

/** The commando's weapon out, its verb (`GunVerb`); null without one. */
function gunOut(u: Unit | undefined): { action: VerbAction; gun: GunDef } | null {
  const action = u?.verb
  if (!action || !action.weapon || action.phase === 'end' || !isGunVerb(action.verb)) return null
  return { action, gun: GUNS[action.verb] }
}

/**
 * Whether the commando `id` could not shoot its weapon at `target` from where it is, and why:
 * the test of its shot (`fireGun`: FUN_00426cf0, the range and the line) at what the tap aims
 * at. The game asks it of the point under the mouse for its cursor (ClassAUDisparar's method
 * 14, FUN_004276f0), which is the weapon's cursor of "no" (CUR_NPISTOLA, CUR_NPTOMIRA) when the
 * answer is no; with a finger, the engine asks it of the tap (OURS). Null for one that can, or
 * that has no weapon out.
 */
export function weaponBlocked(w: Sim, id: string, target: VerbTarget): 'range' | 'line' | null {
  const u = w.unit(id)
  const out = gunOut(u)
  if (!u || !out) return null
  const { object, unit, point } = gunAim(w, u, target)
  const element = object ?? unit
  const to = element ? shotPoint(element) : point!
  return shotBlocked(w.mesh, w.obstacles, shotPoint(u), to, u.sector, out.gun.range)
}

/**
 * Whether a tap of the commando `id` on the map now would be a shot: its weapon out, neither
 * cooling down (the tap only turns it) nor in a burst (the tap does nothing). Drawing it or
 * aiming, the tap aims anew.
 */
export function weaponReady(w: Sim, id: string): boolean {
  const out = gunOut(w.unit(id))
  return (
    out !== null && (out.action.state === GUN_STATE.out || out.action.state === GUN_STATE.aiming)
  )
}

/**
 * Whether the commando `id` is still on the shot it aimed: aiming (turning, or waiting to be
 * drawn), in the burst, or with its weapon's DISPARA… not over yet. A shot refused (IM) is
 * over.
 */
export function firing(w: Sim, id: string): boolean {
  const u = w.unit(id)
  const out = gunOut(u)
  if (!u || !out) return false
  const { action, gun } = out
  if (action.state === GUN_STATE.aiming || action.state === GUN_STATE.burst) return true
  if (u.pose?.name !== gun.fire) return false
  return !(u.sequence === gun.fire && u.timePos >= sequenceTicks(u, gun.fire))
}

/**
 * One tick of ClassAUDisparar (method 3, FUN_00427bd0):
 * - drawing (`+0x104` > 0): it only counts down; a tap meanwhile leaves the shot pending, which
 *   goes off once it is drawn.
 * - 1, the weapon out: without ammunition (the submachine gun's or the rifle's, spent), it stops
 *   (method 13, IM). The pistol never runs out, so it stays out.
 * - 2, aiming: facing its angle within 5°, or once its counter of 4 has run out, it shoots
 *   (`fireGun`).
 * - 3, cooling down: its ticks (`+0xfc`) are counted, and in the one after them it is back to 1.
 * - 5, the burst (`stepBurst`).
 * The pose (OURS: the port does not follow the ANMs' chains): once the weapon's DESENFUNDA… or
 * DISPARA… is over, or once it is no longer hurt, its APUNTA…, while the weapon is out. Returns
 * whether the action is over.
 */
function stepGun(w: Sim, u: Unit, action: VerbAction): boolean {
  const hold = action.weapon!
  const gun = GUNS[action.verb as GunVerb]
  if (hold.drawing > 0) {
    hold.drawing--
    return false
  }
  holdAim(u, gun)
  switch (action.state) {
    case GUN_STATE.cooling:
      // Compared before it is counted down (`0x427dc3`).
      if (hold.cooldown-- < 1) action.state = GUN_STATE.out
      return false
    case GUN_STATE.burst:
      stepBurst(w, u, action)
      return false
    case GUN_STATE.out:
      if (ammoOf(u, action.verb as GunVerb) > 0) return false
      putGunAway(w, u, action)
      endVerbAction(action)
      return true
    case GUN_STATE.aiming:
      if (Math.abs(wrap180(u.angle - action.angle)) >= PISTOL.AIM_TOLERANCE && action.ticks-- >= 1)
        return false
      fireGun(w, u, action)
      return false
  }
  return false
}

/** The ammunition left for the weapon (`+0x48[i]`): the pistol's never runs out. */
function ammoOf(u: Unit, verb: GunVerb): number {
  return u.kit?.ammo[verb] ?? 1
}

/** The weapon's APUNTA… while it is out, once the other animations are over (`stepGun`). */
function holdAim(u: Unit, gun: GunDef): void {
  if (u.hurt > 0) return
  const pose = u.pose?.name
  if (pose === gun.aim) return
  const over =
    !pose ||
    ((pose === gun.draw || pose === gun.fire) &&
      u.sequence === pose &&
      u.timePos >= sequenceTicks(u, pose))
  if (over) requestPose(u, gun.aim, 1)
}

/**
 * The shot of state 2 (FUN_00427bd0): first the test (FUN_00426cf0: in range, the weapon's
 * + 0.1 in 3D between the two shot points, or to the point aimed at, and a free line,
 * `shotBlocked`); failing it, nothing aimed at (FUN_00426470), it says IM and has the weapon
 * out (state 1). Then the muzzle flash (DISPAROPISTOLA, DISPAROMETRALLETA) on the hot spot of
 * its DISPARA… (speed 1, once), and FUN_004273e0:
 * - the pistol's shot goes off in this same tick (FUN_005d2c70 at the element, FUN_005d2e80 at a
 *   point), and the rifle's (FUN_005d3070, FUN_005d3280): its record, resolved (`resolveShot`).
 *   Then nothing aimed at and its ticks of cooling down (state 3). The pistol spends nothing, the
 *   rifle a round; with none left, its verb is no longer available.
 * - the submachine gun's burst is armed (types 9 and 10, `armBurst`): MET0 starts on the
 *   shooter (`holdBurstNoises`), state 5; nothing spent, no cooling down yet.
 * An element no longer there to shoot at (carried, picked up) is not shot at (OURS: IM).
 */
function fireGun(w: Sim, u: Unit, action: VerbAction): void {
  const hold = action.weapon!
  const verb = action.verb as GunVerb
  const gun = GUNS[verb]
  const element = shotElement(w, action)
  const from = shotPoint(u)
  const to: Vec3 | null = hold.shot === 'element' ? element && shotPoint(element) : hold.point
  const target = hold.shot === 'element' ? (action.unit ?? action.object) : null
  const blocked = to ? shotBlocked(w.mesh, w.obstacles, from, to, u.sector, gun.range) : 'line'
  if (!to || blocked) {
    forgetAim(action)
    w.lastShot = { tick: w.tick, shooter: u.id, target, outcome: blocked ?? 'line' }
    action.state = GUN_STATE.out
    say(w, u, 'IM')
    return
  }
  if (gun.flash)
    w.flashes.push({
      id: `${u.id}:${gun.flash.sequence}:${w.tick}`,
      anim: gun.flash.anim,
      sequence: gun.flash.sequence,
      x: u.x,
      y: u.y,
      z: u.z,
      angle: u.angle,
      tick: w.tick,
      ticks: gun.flash.ticks,
      shooter: u.id,
      muzzle: gun.fire,
    })
  clearCrouch(u)
  playOnce(u, gun.fire)
  action.ticks = sequenceTicks(u, gun.fire)
  if (!gun.shot) {
    // At an element, its feet (`+8..+0x10`) and how it moved; at a point, the point aimed at.
    const aim: Vec3 = element ? [element.x, element.y, element.z] : hold.point!
    const moved = (element && w.moves.get(element.id)) ?? ([0, 0] as const)
    forgetAim(action)
    hold.burst = armSmgBurst(w, u, aim, moved)
    u.sound = SMG_SOUND
    action.state = GUN_STATE.burst
    w.lastShot = { tick: w.tick, shooter: u.id, target, outcome: 'burst' }
    return
  }
  forgetAim(action)
  const record = aimShot(w.mesh, w.obstacles, gun.shot, u, from, to, target)
  resolveShot(shotSink(w), record)
  w.lastShot = {
    tick: w.tick,
    shooter: u.id,
    target,
    outcome: record.hit === null ? 'miss' : 'hit',
  }
  if (u.kit) spend(u.kit, verb)
  hold.cooldown = gun.cooldown
  action.state = GUN_STATE.cooling
}

/**
 * The burst armed (`armBurst`, FUN_005cfdf0; FUN_005d0250 at an element adds its last move):
 * 5 bullets over 20°. Its random numbers are the shooter's (FUN_005c08f0, seeded with
 * `bicho+0x14`; OURS: seeded with its id and the tick).
 */
function armSmgBurst(w: Sim, u: Unit, aim: Vec3, moved: readonly [number, number]): Burst {
  return armBurst(u, aim, SMG.SPREAD, SMG.ROUNDS, moved, footprintSeed(`${u.id}:${w.tick}`))
}

/**
 * One tick of the burst (state 5, `0x427def` → FUN_005d4100, `burstBullet`): the commando's
 * bullet (`commandoBullet`, FUN_005d1a00). With none left, MET0 stops (FUN_005d9840(0)) and it
 * is over: 10 ticks of cooling down, state 3; that last bullet spends nothing. Otherwise one
 * round is spent (`spendRounds`), and below 1 the verb is no longer available.
 */
function stepBurst(w: Sim, u: Unit, action: VerbAction): void {
  const hold = action.weapon!
  const { end, more } = burstBullet(hold.burst!, u)
  resolveShot(shotSink(w), commandoBullet(w.mesh, w.obstacles, u, shotPoint(u), end))
  if (more) {
    if (u.kit) spendRounds(u.kit, 'METRALLETA', 1)
    return
  }
  u.sound = null
  hold.burst = null
  hold.cooldown = SMG.COOLDOWN
  action.state = GUN_STATE.cooling
}

/**
 * The MET0 of a commando's burst (ClassAUDisparar's record, FUN_00426f20: kind 3), on the shooter
 * while it lasts: the game starts it with the burst and stops it at its end or with the action
 * (FUN_005d9840), dying included.
 */
export function holdBurstNoises(w: Sim): void {
  for (const u of w.units) {
    if (!u.kit) continue
    const on = !u.death && u.verb?.phase !== 'end' && u.verb?.weapon?.burst != null
    holdNoise(w.lastingNoises, noiseOf(u, { kind: NOISE.danger, code: 'MET0' }), on)
  }
}

/** The element the weapon aims at, if it is still there to be shot at: on the map, not carried. */
function shotElement(w: Sim, action: VerbAction): (Body & { id: string }) | null {
  if (action.object) {
    const o = w.object(action.object)
    return o && lying(o) ? o : null
  }
  const s = action.unit ? w.unit(action.unit) : undefined
  return s && s.holder === null ? s : null
}

/** FUN_00426470: nothing aimed at, no shot pending. */
function forgetAim(action: VerbAction): void {
  action.unit = null
  action.object = null
  action.weapon!.shot = null
  action.weapon!.point = null
}

/**
 * ClassAUDisparar's stop (method 13, FUN_004261e0), when its verb is touched again, another
 * action takes its place or it has no ammunition left: it lets the animation go
 * (MSGA_ARMA_ENFUNDADA), says NM if it has ammunition left and IM if not, the burst's MET0 stops
 * if it was sounding, and it has no weapon (state 0). Dying, `die` lets it go with nothing said.
 */
function putGunAway(w: Sim, u: Unit, action: VerbAction): void {
  u.pose = null
  say(w, u, ammoOf(u, action.verb as GunVerb) > 0 ? 'NM' : 'IM')
  if (action.weapon?.burst) u.sound = null
  action.state = GUN_STATE.none
  action.weapon = null
  setHeight(u)
}

/** The weapon out: a tap on the map is its target (its method 4 takes MSGA_ACTUASOBRE*). */
export const GUN: VerbMechanic = { start: startGun, step: stepGun, cancel: putGunAway, aim: aimGun }
