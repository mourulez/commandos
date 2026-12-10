import { describe, expect, it } from 'vitest'

import {
  BOAT_MAX_RUDDER,
  BOAT_RUDDER_RATE,
  createVehicle,
  ENGINE_FADE_TICKS,
  ENGINE_VOLUME,
  settleVehicle,
  stepVehicle,
  vehicleGoTo,
  vehicleKind,
  vehicleRules,
  vehicleSetSpeed,
  vehicleSound,
  vehicleStop,
  wrap180,
  type Pose,
  type VehicleState,
} from '../vehicle'

/** MAPA0001's patrol boat: VELMAX 4, a hull whose farthest vertex is (240, 40). */
const boat = (): VehicleState =>
  createVehicle({
    kind: 'boat',
    maxSpeed: 4,
    radius: Math.hypot(240, 40),
    hull: [],
    sequence: 'LANCHA',
    sound: 'CAMN',
  })

/** Runs `ticks` ticks, moving the pose as the world does when nothing is in the way. */
function run(v: VehicleState, pose: Pose, ticks: number): Pose {
  for (let t = 0; t < ticks; t++) {
    const step = stepVehicle(v, pose)
    pose.x += step.dx
    pose.y += step.dy
    pose.angle = (((pose.angle + step.turn) % 360) + 360) % 360
    settleVehicle(v, pose, step)
  }
  return pose
}

describe('vehicleKind', () => {
  it('models MotorLancha only', () => {
    expect(vehicleKind('MotorLancha')).toBe('boat')
    expect(vehicleKind('MOTORLANCHA')).toBe('boat')
    expect(vehicleKind('MotorAuto')).toBeNull()
    expect(vehicleKind('MotorAliado')).toBeNull()
  })
})

describe('wrap180', () => {
  it('folds into [−180, 180)', () => {
    expect([0, 180, -180, 190, -190, 360, 540].map(wrap180)).toEqual([
      0, -180, -180, -170, 170, 0, -180,
    ])
  })
})

describe("the boat's rules (SimLancha, ParachoquesDuroLancha)", () => {
  const rules = vehicleRules('boat')
  const water = { typeId: 1, flags: 0 }
  const deep = { typeId: 3, flags: 0 }
  const land = { typeId: 0, flags: 0 }
  const closed = { typeId: 1, flags: 4 }

  it('its centre crosses into any sector without flag 4', () => {
    expect([water, land, closed].map(rules.enters)).toEqual([true, true, false])
  })

  it('its hull stops at any edge but one into open water', () => {
    expect([water, deep, land, closed, null].map(rules.stops)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ])
  })

  it('touches land at an edge with land on either side', () => {
    expect(rules.touchesLand(water, deep)).toBe(false)
    expect(rules.touchesLand(water, land)).toBe(true)
    expect(rules.touchesLand(land, water)).toBe(true)
    expect(rules.touchesLand(water, null)).toBe(false)
  })
})

describe('the motor (MotorVehiculo)', () => {
  it('starts a new point at VELMAX, forwards', () => {
    const v = boat()
    vehicleSetSpeed(v, 2)
    vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, 500, 0)
    expect(v).toMatchObject({ drive: 2, hasGoal: true, goal: [500, 0], target: [500, 0], speed: 4 })
  })

  it('the same goal again changes nothing; after MSGO_MOTOR_PARAR it starts again', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 3, 0)
    stepVehicle(v, pose)
    expect(v).toMatchObject({ drive: 0, reached: [3, 0] })
    vehicleGoTo(v, pose, 3, 0)
    expect(v).toMatchObject({ drive: 0, reached: [3, 0] })
    vehicleStop(v)
    expect(v.hasGoal).toBe(false)
    vehicleGoTo(v, pose, 3, 0)
    expect(v).toMatchObject({ drive: 2, reached: null })
  })

  it('goes backwards to a point more than 135° behind and nearer than 3 radii', () => {
    const v = boat()
    vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, -500, 10)
    expect(v.drive).toBe(3)
    vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, -800, 10)
    expect(v.drive).toBe(2)
    vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, -10, 500)
    expect(v.drive).toBe(2)
  })

  it('reports the point reached nearer than √(v² + 256), and stops', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 17, 0)
    stepVehicle(v, pose)
    expect(v).toMatchObject({ drive: 2, reached: null })
    vehicleGoTo(v, pose, 16, 0)
    expect(stepVehicle(v, pose)).toEqual({ dx: 0, dy: 0, turn: 0 })
    expect(v).toMatchObject({ drive: 0, reached: [16, 0] })
  })

  it('stops, with no message, when its goal is taken away', () => {
    const v = boat()
    vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, 500, 0)
    vehicleStop(v)
    expect(v).toMatchObject({ drive: 0, hasGoal: false, reached: null, unreachable: null })
  })

  it('gives up after three reversals in 8 ticks, and reports its goal unreachable', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 500, 0)
    // Back and forth: each step goes the opposite way to the one before.
    for (let t = 0; t < 4; t++) {
      stepVehicle(v, pose)
      pose.x = t % 2 ? 0 : 1
      settleVehicle(v, pose, { dx: 0, dy: 0 })
    }
    expect(v.reversals & 0xff).toBe(0b111)
    stepVehicle(v, pose)
    expect(v).toMatchObject({ gaveUp: true, target: [pose.x, pose.y] })
    stepVehicle(v, pose)
    expect(v).toMatchObject({ drive: 0, reached: null, unreachable: [500, 0] })
  })

  it('counts a turn across 0° as a turn the other way, as the folded angles say', () => {
    const v = boat()
    const angles = [358, 359, 1]
    const pose = { x: 0, y: 0, angle: angles[0]! }
    for (const angle of angles.slice(1)) {
      stepVehicle(v, pose)
      pose.angle = angle
      settleVehicle(v, pose, { dx: 0, dy: 0 })
    }
    expect(v.turnReversals & 1).toBe(1)
  })
})

describe('the simulator (SimLancha)', () => {
  it('takes a tenth of the step asked and nine of the last one', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 1000, 0)
    const first = stepVehicle(v, pose)
    expect(first).toEqual({ dx: 0.4, dy: 0, turn: 0 })
    settleVehicle(v, pose, first)
    expect(stepVehicle(v, pose).dx).toBeCloseTo(0.9 * 0.4 + 0.4, 12)
    expect(run(v, pose, 100) && stepVehicle(v, pose).dx).toBeCloseTo(4, 3)
  })

  it('keeps drifting when nothing asks', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    v.lastStep = { dx: 4, dy: 0 }
    expect(stepVehicle(v, pose)).toEqual({ dx: 3.6, dy: 0, turn: 0 })
  })

  it('turns the rudder 22.5° a tick at most, up to 50°', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 0, 1000)
    const rudders = [1, 2, 3].map(() => (stepVehicle(v, pose), v.rudder))
    expect(rudders).toEqual([BOAT_RUDDER_RATE, 2 * BOAT_RUDDER_RATE, BOAT_MAX_RUDDER])
  })

  it('moves as a bicycle: it turns v·sin δ·cos δ / L and goes v·cos² δ', () => {
    const v = boat()
    v.rudder = BOAT_MAX_RUDDER
    v.rudderAsked = BOAT_MAX_RUDDER
    v.speedAsked = 4
    const step = stepVehicle(v, { x: 0, y: 0, angle: 0 })
    const d = (50 * Math.PI) / 180
    const wheelbase = Math.hypot(240, 40) / 4
    const turn = ((4 * Math.sin(d) * Math.cos(d)) / wheelbase) * (180 / Math.PI)
    expect(step.turn).toBeCloseTo(turn, 9)
    // A tenth of it, as nothing moved it the tick before.
    expect(Math.hypot(step.dx, step.dy)).toBeCloseTo(0.4 * Math.cos(d) ** 2, 9)
    // Along its facing turned by half the turn.
    expect((Math.atan2(step.dy, step.dx) * 180) / Math.PI).toBeCloseTo(turn / 2, 9)
  })

  it('does not turn the step after touching land', () => {
    const v = boat()
    v.rudder = BOAT_MAX_RUDDER
    v.rudderAsked = BOAT_MAX_RUDDER
    v.speedAsked = 4
    v.landTouched = true
    expect(stepVehicle(v, { x: 0, y: 0, angle: 0 }).turn).toBe(0)
    expect(v.landTouched).toBe(false)
  })

  it('sails to a point ahead and turns towards one to a side, then drifts to a stop', () => {
    const near = Math.sqrt(16 + 256)
    for (const [x, y] of [
      [400, 0],
      [600, 600],
    ] as const) {
      const v = boat()
      const pose = { x: 0, y: 0, angle: 0 }
      vehicleGoTo(v, pose, x, y)
      let ticks = 0
      while (!v.reached && ticks++ < 600) run(v, pose, 1)
      expect(v.reached).toEqual([x, y])
      expect(Math.hypot(pose.x - x, pose.y - y)).toBeLessThan(near)
      const at = { ...pose }
      run(v, pose, 200)
      // Nine tenths of the step a tick: at most ten steps on.
      expect(Math.hypot(pose.x - at.x, pose.y - at.y)).toBeLessThan(10 * 4)
      // Asymptotically: the 0.01 floor is on the step asked, not on the one taken.
      const drift = stepVehicle(v, pose)
      expect(Math.hypot(drift.dx, drift.dy)).toBeLessThan(1e-6)
    }
  })
})

describe("the motor's sound (MotorVehiculo method 38)", () => {
  it('is off while the vehicle waits', () => {
    const v = boat()
    run(v, { x: 0, y: 0, angle: 0 }, 10)
    expect(vehicleSound(v)).toBeNull()
  })

  it('comes on while it moves, at 0.75, silent in its first three ticks', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 5000, 0)
    const volumes = [1, 2, 3, 4, 5].map(() => (run(v, pose, 1), vehicleSound(v)?.volume))
    expect(volumes).toEqual([0, 0, 0, ENGINE_VOLUME, ENGINE_VOLUME])
    expect(vehicleSound(v)).toEqual({ effect: 'CAMN', volume: 0.75 })
  })

  it('fades out in eight ticks once it stops, and then goes off', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 5000, 0)
    run(v, pose, 10)
    vehicleStop(v)
    const volumes = Array.from({ length: ENGINE_FADE_TICKS + 1 }, () => {
      run(v, pose, 1)
      return vehicleSound(v)?.volume ?? null
    })
    expect(volumes).toEqual([
      ...[7, 6, 5, 4, 3, 2, 1, 0].map((n) => (n * ENGINE_VOLUME) / ENGINE_FADE_TICKS),
      null,
    ])
  })

  it('still sounds on the tick it reaches its point', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    run(v, pose, 5)
    vehicleGoTo(v, pose, 10, 0)
    run(v, pose, 1)
    expect(v.reached).toEqual([10, 0])
    expect(vehicleSound(v)?.volume).toBe(ENGINE_VOLUME)
    run(v, pose, 1)
    expect(vehicleSound(v)?.volume).toBe((7 * ENGINE_VOLUME) / ENGINE_FADE_TICKS)
  })

  it('never sounds without a .WAV', () => {
    const v = createVehicle({ ...boat(), sound: null })
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 5000, 0)
    run(v, pose, 10)
    expect(vehicleSound(v)).toBeNull()
  })
})
