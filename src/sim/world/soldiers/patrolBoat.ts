// The patrol boat's attack (docs/motor/vehiculos.md): what its crew (patrolBoat.ts) and its turret
// (turret.ts) ask of the World.

import { armBurst, burstBullet } from '../../burst'
import { CUSTODY } from '../../custody'
import { footprintSeed } from '../../footprints'
import { NOISE_RADIUS } from '../../hearing'
import { holdNoise, NOISE, type NoiseCode, noiseOf } from '../../noise'
import { type CrewHost, crewLost, crewSees, stepCrew } from '../../patrolBoat'
import { bulletShot, resolveShot, shotPoint } from '../../shot'
import { FL, type SightTarget } from '../../sight'
import {
  stepTurret,
  TURRET_SEQ,
  turretAim,
  turretFacing,
  type TurretHost,
  type TurretState,
} from '../../turret'
import { fixLookout, lookoutOn, lookoutSaw } from '../../watch'
import { shotSink } from '../impacts/shots'
import type { Sim } from '../internals'
import type { Unit } from '../unit'

/** The turret's burst sound (FUN_005cf7d0(3, code, 0.75), from its reader FUN_005343b0). */
const TURRET_VOLUME = 0.75

/** A turret's muzzle flash (DISPARO.ANM): what its hot spots default to (FUN_005ec970). */
export const TURRET_FLASH = 'DISPAROVEHICULOS'

/** What acLVigilar tells the boat's other actions: losing its target (`stepLookout`). */
export function lookoutHost(u: Unit) {
  return {
    x: u.x,
    y: u.y,
    angle: u.angle,
    lost: () => {
      if (u.crew) crewLost(u.crew)
    },
  }
}

/**
 * The patrol boat's acLVigilar and acclancha in this tick: what its vision saw
 * (MSGA_VISTA_ELEMENTOVISIBLE, FUN_0050e4c0), in the order seen: an element of side 2 (the
 * commandos, alive or dead, FUN_0040893b) is MSGA_ENEMIGO_VISTO to acclancha (`crewSees`), and
 * then, if it is the one the vision follows, seen there (`lookoutSaw`). Then acclancha's tick
 * (`stepCrew`): the turret's aim, and the motor stopped and the patrol paused, or unpaused.
 */
export function stepCrewOf(w: Sim, u: Unit, byId: ReadonlyMap<string, SightTarget>): void {
  const crew = u.crew!
  const lookout = u.lookout!
  const host: CrewHost = {
    x: u.x,
    y: u.y,
    fixVision: (id, at) => fixLookout(lookout, id, [at[0], at[1], at[2]]),
    turretAim: (at) => {
      if (u.turret) turretAim(u.turret, at)
    },
    moving: w.moves.has(u.id),
    stopMotor: () => w.order({ type: 'stop', unit: u.id }),
    watchOn: () => lookoutOn(lookout),
  }
  for (const id of u.sight?.seen ?? []) {
    const t = byId.get(id)
    if (!t || t.side !== 2) continue
    const seen = w.unit(id)
    crewSees(
      crew,
      {
        id,
        x: t.x,
        y: t.y,
        z: t.z,
        height: t.height,
        dead: (t.flags & FL.DEAD) !== 0,
        detained: seen?.custody.mode === CUSTODY.detained,
        aboard: seen?.aboard != null,
      },
      host,
    )
    lookoutSaw(lookout, id, [t.x, t.y, t.z])
  }
  stepCrew(crew, host)
}

/**
 * ClassAcTorreta's tick (`stepTurret`): its burst (`armBurst` at the point, `.ARCO` and
 * `.RAFAGA`; its sound, `.SONIDOMETRALLETA`, on the vehicle while it lasts) lets out a bullet a
 * tick from the vehicle's point. A German vehicle's are a soldier's (type 0, FUN_005d2850 with a
 * height of 0: `bulletShot`; the burst's constructor, FUN_005cfbe0, by the side of the shooter):
 * their dust hits the commandos with 30. Its muzzle flashes (DISPAROVEHICULOS, the default of the
 * turret's hot spots, FUN_005ec970) on the two hot spots of its graphic's METRALLETA (OURS: one
 * for each bullet, as the nest's RAFAGANIDO).
 */
export function stepTurretOf(w: Sim, u: Unit, t: TurretState): void {
  const host: TurretHost = {
    x: u.x,
    y: u.y,
    z: u.z,
    angle: u.angle,
    fire: (point, arc, rounds) => {
      t.burst = armBurst(u, point, arc, rounds, [0, 0], footprintSeed(`${u.id}:${w.tick}`))
      u.gunSound = { effect: t.sound, volume: TURRET_VOLUME }
    },
    burstTick: () => {
      const b = t.burst
      if (!b) return false
      const { end, more } = burstBullet(b, u)
      const from = shotPoint(u)
      resolveShot(
        shotSink(w),
        bulletShot(
          w.mesh,
          w.obstacles,
          { id: u.id, sector: u.sector },
          from,
          (Math.atan2(end[1] - from[1], end[0] - from[0]) * 180) / Math.PI,
          Math.hypot(end[0] - from[0], end[1] - from[1]),
          [0, 0],
          end[2],
        ),
      )
      turretFlashes(w, u, t)
      if (!more) {
        t.burst = null
        u.gunSound = null
      }
      return more
    },
  }
  stepTurret(t, host)
}

/**
 * A turret's lasting noise, on while its burst sounds: the code of its sound (`.SONIDOMETRALLETA`,
 * METL the boat's), kind 3 (FUN_00534160 and FUN_005343b0 to the burst, FUN_005cf7d0).
 */
export function holdTurretNoises(w: Sim): void {
  for (const u of w.units) {
    const code = u.turret?.sound
    if (code === undefined || !(code in NOISE_RADIUS)) continue
    holdNoise(
      w.lastingNoises,
      noiseOf(u, { kind: NOISE.danger, code: code as NoiseCode }),
      !u.death && u.gunSound !== null,
    )
  }
}

/** The turret's muzzle flashes, one on each hot spot of its METRALLETA. */
function turretFlashes(w: Sim, u: Unit, t: TurretState): void {
  const [px, py, pz] = t.position
  const a = (u.angle * Math.PI) / 180
  for (const hotspot of [0, 1])
    w.flashes.push({
      id: `${u.id}:turret:${hotspot}:${w.tick}`,
      anim: 'DISPARO',
      sequence: TURRET_FLASH,
      x: u.x + px * Math.cos(a) - py * Math.sin(a),
      y: u.y + px * Math.sin(a) + py * Math.cos(a),
      z: u.z + pz,
      angle: turretFacing(t),
      tick: w.tick,
      ticks: 2,
      shooter: u.id,
      muzzleAnim: t.anim,
      muzzle: TURRET_SEQ.fire,
      hotspot,
    })
}
