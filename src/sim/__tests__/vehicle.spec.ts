import { describe, expect, it } from 'vitest'

import {
  BOAT_MAX_RUDDER,
  BOAT_RUDDER_RATE,
  createVehicle,
  stepVehicle,
  vehicleGoTo,
  vehicleKind,
  vehicleSetSpeed,
  vehicleStop,
  wrap180,
  type Pose,
  type VehicleState,
} from '../vehicle'

/** MAPA0001's patrol boat: VELMAX 4, a hull whose farthest vertex is (240, 40). */
const boat = (): VehicleState =>
  createVehicle({ kind: 'boat', maxSpeed: 4, radius: Math.hypot(240, 40), sequence: 'LANCHA' })

/** Runs `ticks` ticks, moving the pose as the world does. */
function run(v: VehicleState, pose: Pose, ticks: number): Pose {
  for (let t = 0; t < ticks; t++) {
    const step = stepVehicle(v, pose)
    pose.x += step.dx
    pose.y += step.dy
    pose.angle = (((pose.angle + step.turn) % 360) + 360) % 360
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

describe('the motor (MotorVehiculo)', () => {
  it('starts a new point at VELMAX, forwards; the same point again changes nothing', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleSetSpeed(v, 2)
    vehicleGoTo(v, pose, 500, 0)
    expect(v).toMatchObject({ drive: 2, target: [500, 0], speed: 4 })
    vehicleSetSpeed(v, 3)
    vehicleStop(v)
    vehicleGoTo(v, pose, 500, 0)
    expect(v).toMatchObject({ drive: 0, speed: 3 })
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

  it('reports the point reached nearer than its speed, and stops', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 3.9, 0)
    expect(stepVehicle(v, pose)).toEqual({ dx: 0, dy: 0, turn: 0 })
    expect(v).toMatchObject({ drive: 0, reached: [3.9, 0] })
  })
})

describe('the simulator (SimLancha)', () => {
  it('goes straight at the speed asked, and stops when nothing asks', () => {
    const v = boat()
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 100, 0)
    expect(stepVehicle(v, pose)).toEqual({ dx: 4, dy: 0, turn: 0 })
    vehicleStop(v)
    expect(stepVehicle(v, pose)).toEqual({ dx: 0, dy: 0, turn: 0 })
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
    expect(Math.hypot(step.dx, step.dy)).toBeCloseTo(4 * Math.cos(d) ** 2, 9)
    // Along its facing turned by half the turn.
    expect((Math.atan2(step.dy, step.dx) * 180) / Math.PI).toBeCloseTo(turn / 2, 9)
  })

  it('sails to a point ahead and turns towards one to a side', () => {
    const v = boat()
    const pose = run(
      v,
      (vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, 400, 0), { x: 0, y: 0, angle: 0 }),
      200,
    )
    expect(v.reached).toEqual([400, 0])
    expect(Math.hypot(pose.x - 400, pose.y)).toBeLessThan(4)
    const w = boat()
    const start = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(w, start, 600, 600)
    const after = run(w, start, 300)
    expect(w.reached).toEqual([600, 600])
    expect(Math.hypot(after.x - 600, after.y - 600)).toBeLessThan(4)
  })
})
