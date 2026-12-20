// A soldier's weapon (ClassAcDisparar, vtable 0x6ecf5c): it draws and fires when the brain tells
// it to (brain.ts), with the same shot record and resolver as the commandos' pistol (shot.ts).
// Pure: the world carries the shots out (`GunHost`). See docs/motor/disparo.md.

import { nextRandom } from './footprints'
import type { Vec3 } from './shot'

/** `.TIPOARMA` (`+0x30`): 0 the rifle (anything else), 1 METRALLETA, 2 PISTOLA. */
export const WEAPON = { rifle: 0, smg: 1, pistol: 2 } as const
export type Weapon = (typeof WEAPON)[keyof typeof WEAPON]

/** `+0x2c`: 0 nothing, 1 aiming, 2 firing. */
export const GUN_MODE = { none: 0, aim: 1, fire: 2 } as const
/** `+0x38`: 0 to draw, 1 drawn, 2 firing. */
export const GUN_PHASE = { draw: 0, drawn: 1, firing: 2 } as const

/** The reload when the MIS gives none (FUN_004fda00): 15 ticks. */
export const DEFAULT_RELOAD = 15

/** The soldiers' animations (ALEMAN2.ANM): drawing the weapon and firing it (priority 6). */
export const GUN_SEQ = { draw: 'DESENFUNDAR', fire: 'DISPARAR' } as const

/** What AcDisparar reads from the MIS (FUN_004fd360). */
export interface GunParams {
  weapon: Weapon
  /** `.TIEMPORECARGA` (`+0x50`). */
  reload: number
}

export interface GunState {
  /** `+0x24`: on (2) until the soldier dies (MSGA_ARGG). */
  active: boolean
  mode: number
  readonly weapon: Weapon
  /** `+0x34`: ticks the animation still has to play. */
  wait: number
  phase: number
  /** `+0x3c`, `+0x40`: how long DESENFUNDAR and DISPARAR last in its ANM. */
  readonly drawTicks: number
  readonly fireTicks: number
  /** `+0x44`: where it aims, degrees. */
  angle: number
  /** `+0x48`, `+0x4c`: the burst's direction and what it turns a tick (the submachine gun). */
  burstAngle: number
  burstStep: number
  /** A burst under way (OURS: the game reads it from the count and the weapon). */
  burst: boolean
  readonly reload: number
  /** `+0x54`: ticks to the next shot. */
  count: number
  /** `+0x58`: at an element (`target`) or at a point (`point`). */
  target: string | null
  point: Vec3 | null
  /** OURS: the game's `rand()`, a generator of its own seeded with the soldier's name. */
  random: number
}

export function createGun(
  params: GunParams,
  seed: number,
  durations: { draw: number; fire: number },
): GunState {
  return {
    active: true,
    mode: GUN_MODE.none,
    weapon: params.weapon,
    wait: 0,
    phase: GUN_PHASE.draw,
    drawTicks: durations.draw,
    fireTicks: durations.fire,
    angle: 0,
    burstAngle: 0,
    burstStep: 0,
    burst: false,
    reload: params.reload,
    count: 0,
    target: null,
    point: null,
    random: seed,
  }
}

/** MSGA_APUNTAR_AT(angle): it aims there, unless it is firing. */
export function aimAt(gun: GunState, angle: number): void {
  gun.angle = angle
  gun.active = true
  if (gun.mode !== GUN_MODE.fire) gun.mode = GUN_MODE.aim
}

/** MSGA_DISPARAR_ON(element): it fires at the element. */
export function fireOn(gun: GunState, target: string): void {
  gun.target = target
  gun.point = null
  gun.active = true
  gun.mode = GUN_MODE.fire
}

/** MSGA_DISPARAR_SIN_OBJETIVO(point): it fires at the point, with no element. */
export function fireAt(gun: GunState, point: Vec3): void {
  gun.point = point
  gun.target = null
  gun.active = true
  gun.mode = GUN_MODE.fire
}

/** MSGA_APUNTAR_OFF: it stops aiming (only while it aims). */
export function aimOff(gun: GunState): void {
  if (gun.mode !== GUN_MODE.aim) return
  gun.mode = GUN_MODE.none
  gun.phase = GUN_PHASE.draw
}

/** MSGA_DISPARAR_OFF: it stops firing (only while it fires). */
export function fireOff(gun: GunState): void {
  if (gun.mode !== GUN_MODE.fire) return
  gun.mode = GUN_MODE.none
  gun.phase = GUN_PHASE.draw
  gun.burst = false
}

/** What the gun asks of the world. */
export interface GunHost {
  /** Asks for one of its animations (priority 6), from its first frame; null lets it go. */
  pose(name: string | null): void
  /** Where its element is to fire at (its shot point), or null if it is gone. */
  aimPoint(target: string): Vec3 | null
  /** One shot of the rifle or the pistol, at the element (`target`) or at the point. */
  shoot(to: Vec3, target: string | null): void
  /** The submachine gun's MET0, once a burst. */
  burstSound(): void
  /**
   * One bullet of the submachine gun, `distance` away along `angle` with the jitter: at the feet
   * of its element (`target`) or at the point `to` (FUN_004fd660).
   */
  bullet(
    angle: number,
    distance: number,
    jitter: [number, number],
    to: Vec3,
    target: string | null,
  ): void
  /** Its place and its shot point, to measure the burst from. */
  readonly from: Vec3
  /** FUN_004fd530: MSGO_MOTOR_PARAR and MSGO_MOTOR_SETANG(angle): it fires standing. */
  hold(angle: number): void
}

/** The game's `rand()` on the gun's own state. */
function rand(gun: GunState): number {
  const [value, state] = nextRandom(gun.random)
  gun.random = state
  return value
}

/**
 * One tick of AcDisparar (FUN_004fdf90), while it is on:
 * 1. the count to the next shot goes down;
 * 2. the animations (FUN_004fdc40), with a mode: once the one playing is over, in phase 0
 *    DESENFUNDAR and phase 1; in phase 1, firing, DISPARAR and phase 2; in phase 2 the
 *    submachine gun asks for DISPARAR again each time it ends. Without a mode, its animation goes;
 * 3. firing (FUN_004fdd80), in phase 2, once the count is 0: the count is the reload plus
 *    `rand() % 6`. The rifle and the pistol fire one shot; the submachine gun plays MET0 and starts
 *    a burst of 40°, from 10° to the left of the target, which fires a bullet every other tick
 *    (the count odd) and turns `40 / count` each one;
 * 4. with a mode, it stands and faces where it aims (FUN_004fd530).
 */
export function stepGun(gun: GunState, host: GunHost): void {
  if (!gun.active) return
  if (gun.count > 0) gun.count--
  if (gun.mode === GUN_MODE.none) {
    host.pose(null)
    return
  }
  if (gun.wait > 0) gun.wait--
  else if (gun.phase === GUN_PHASE.draw) {
    host.pose(GUN_SEQ.draw)
    gun.wait = gun.drawTicks
    gun.phase = GUN_PHASE.drawn
  } else if (gun.phase === GUN_PHASE.drawn && gun.mode === GUN_MODE.fire) {
    host.pose(GUN_SEQ.fire)
    gun.wait = gun.fireTicks
    gun.phase = GUN_PHASE.firing
  } else if (gun.phase === GUN_PHASE.firing && gun.weapon === WEAPON.smg) {
    host.pose(GUN_SEQ.fire)
    gun.wait = gun.fireTicks
  }
  if (gun.mode === GUN_MODE.fire && gun.phase === GUN_PHASE.firing) fire(gun, host)
  host.hold(gun.angle)
}

/** FUN_004fdd80. */
function fire(gun: GunState, host: GunHost): void {
  const to = gun.target !== null ? host.aimPoint(gun.target) : gun.point
  if (gun.count === 0) {
    gun.count = gun.reload + (rand(gun) % 6)
    if (!to) return
    if (gun.weapon !== WEAPON.smg) {
      host.shoot(to, gun.target)
      return
    }
    host.burstSound()
    const [x, y] = host.from
    gun.burstStep = 40 / gun.count
    gun.burstAngle = (Math.atan2(to[1] - y, to[0] - x) * 180) / Math.PI - 10
    gun.burst = true
  }
  if (!gun.burst || !to || gun.count <= 0 || gun.count % 2 === 0) return
  const [x, y] = host.from
  const distance = Math.hypot(to[0] - x, to[1] - y)
  const jx = (rand(gun) % 11) - 5
  const jy = (rand(gun) % 11) - 5
  host.bullet(gun.burstAngle, distance, [jx, jy], to, gun.target)
  gun.burstAngle += gun.burstStep
}
