import { describe, expect, it } from 'vitest'

import {
  chooseSeat,
  createCraft,
  craftUse,
  CRAFT_TYPE,
  CRAFT_USE,
  exitCandidates,
  pastHull,
  seatPose,
  shareImpact,
  shoreCandidates,
  sideOnEntry,
  sideOnExit,
  type CraftParams,
} from '../craft'
import { createVehicle, RAFT_MAX_PADDLE, stepVehicle, vehicleGoTo, vehicleKind } from '../vehicle'

/** ZODIAC.MAC: acPilotaje `.TIPOVEH BALSA`, three seats, and MotorBalsa `.VELMAX 4`. */
const ZODIAC: CraftParams = {
  type: CRAFT_TYPE.raft,
  normalSpeed: 5,
  fastSpeed: 10,
  canShoot: true,
  toLand: false,
  seats: [
    { entry: [15, 0, 0], drawn: true, animation: 'EMBARCADO', angle: 180, exitAngle: 30 },
    { entry: [-15, 6, 0], drawn: true, animation: 'EMBARCADO', angle: 0, exitAngle: -60 },
    { entry: [-15, -6, 0], drawn: true, animation: 'EMBARCADO', angle: 0, exitAngle: 130 },
  ],
  sharesImpact: true,
  takesSide: true,
  givesSideBack: false,
  runsOver: false,
  force: 0,
  open: true,
  motor: { kind: 'raft', maxSpeed: 4, radius: 30, hull: [], sequence: 'ANDAR', sound: 'REMA' },
}

describe('the raft as a vehicle', () => {
  it('is built by MotorBalsa', () => {
    expect(vehicleKind('MotorBalsa')).toBe('raft')
    expect(vehicleKind('MotorLancha')).toBe('boat')
  })

  it('lets in by its kind while the driver’s seat is free, and by a seat while one is', () => {
    const c = createCraft(ZODIAC)
    expect(craftUse(c)).toBe(CRAFT_USE.water | CRAFT_USE.seat)
    c.occupants[0] = 'LANCHERO'
    expect(craftUse(c)).toBe(CRAFT_USE.seat)
    c.occupants[1] = 'COMANDO'
    c.occupants[2] = 'CONDUC'
    expect(craftUse(c)).toBe(0)
    c.occupants[0] = null
    expect(craftUse(c)).toBe(CRAFT_USE.water | CRAFT_USE.seat)
    c.occupants[1] = null
    c.occupants[2] = null
    c.seats = c.seats.slice(0, 1)
    c.occupants = [null]
    // A vehicle of one seat is got into only by its kind's bit.
    expect(craftUse(c)).toBe(CRAFT_USE.water)
    c.blocked = true
    expect(craftUse(c)).toBe(0)
  })

  it('seats who has the skill at the helm, and the others from the second seat on', () => {
    const c = createCraft(ZODIAC)
    expect(chooseSeat(c, CRAFT_TYPE.raft)).toEqual({ seat: 0, pilot: true, swap: null })
    expect(chooseSeat(c, 0)).toEqual({ seat: 1, pilot: false, swap: null })
    c.occupants = ['COMANDO', 'CONDUC', null]
    // Nobody drives: the marine takes the helm from the green beret, who goes to the free seat.
    expect(chooseSeat(c, CRAFT_TYPE.raft)).toEqual({ seat: 2, pilot: true, swap: 'COMANDO' })
    c.occupants = [null, 'CONDUC', 'COMANDO']
    expect(chooseSeat(c, 0)).toEqual({ seat: 0, pilot: false, swap: null })
    c.occupants = ['A', 'B', 'C']
    expect(chooseSeat(c, CRAFT_TYPE.raft)).toBeNull()
  })

  it('draws its seats turned by its facing; the helm faces back', () => {
    const [helm] = ZODIAC.seats
    const p = seatPose(helm!, 100, 100, 90)
    expect(p.x).toBeCloseTo(100)
    expect(p.y).toBeCloseTo(115)
    expect(p.angle).toBe(270)
  })

  it('tries its seat’s exit angle first, then round the facing', () => {
    const out = exitCandidates({ x: 0, y: 0 }, 0, 30, 50)
    expect(out[0]![0]).toBeCloseTo(50 * Math.cos(Math.PI / 6))
    expect(out[0]![1]).toBeCloseTo(25)
    expect(out[1]).toEqual([50, 0])
    expect(out.length).toBe(1 + 15 * 8)
  })

  it('sweeps an edge from one end’s angle to the other’s, mirrored: (sin a, cos a)', () => {
    // An edge to the east, from (40, 0) to (40, 40): 0° to 45°. The points go from +y towards +x.
    const out = shoreCandidates({ x: 100, y: 100 }, [140, 140], [140, 100], 30)
    expect(out).toHaveLength(15)
    expect(out[0]![0]).toBeCloseTo(100)
    expect(out[0]![1]).toBeCloseTo(130)
    const last = (42 * Math.PI) / 180
    expect(out[14]![0]).toBeCloseTo(100 + 30 * Math.sin(last))
    expect(out[14]![1]).toBeCloseTo(100 + 30 * Math.cos(last))
    // The angles go from 0° to 360°: an edge across +x is swept the long way (315° − 45°).
    expect(shoreCandidates({ x: 0, y: 0 }, [40, -40], [40, 40], 30)).toHaveLength(90)
  })

  it('rows with two paddles: VELMAX ahead, turning with the difference', () => {
    const v = createVehicle(ZODIAC.motor)
    const pose = { x: 0, y: 0, angle: 0 }
    vehicleGoTo(v, pose, 1000, 0)
    let step = stepVehicle(v, pose)
    expect(step.turn).toBe(0)
    // The push is added in full the first time: (L + R) / 2 = VELMAX.
    expect(step.dx).toBeCloseTo(4)
    v.lastStep = { dx: step.dx, dy: step.dy }
    // The glide keeps 0.8 of it, and the push only tops it up to VELMAX.
    step = stepVehicle(v, pose)
    expect(step.dx).toBeCloseTo(4)

    const turning = createVehicle(ZODIAC.motor)
    vehicleGoTo(turning, pose, 0, 1000)
    step = stepVehicle(turning, pose)
    // 90° to the right: L = 4 − 30·π/2, R = 4 + 30·π/2, scaled to RAFT_MAX_PADDLE.
    const k = 30 * (Math.PI / 2)
    const scale = RAFT_MAX_PADDLE / (4 + k)
    expect(step.turn).toBeCloseTo((((4 + k - (4 - k)) * scale) / 60) * (180 / Math.PI))
    expect(step.turn).toBeGreaterThan(0)
  })

  it('is heard rowing only with somebody at the helm, louder the faster it goes', () => {
    const v = createVehicle(ZODIAC.motor)
    vehicleGoTo(v, { x: 0, y: 0, angle: 0 }, 1000, 0)
    stepVehicle(v, { x: 0, y: 0, angle: 0 })
    stepVehicle(v, { x: 4, y: 0, angle: 0 })
    expect(v.soundOn).toBe(false)
    v.pilot = true
    stepVehicle(v, { x: 8, y: 0, angle: 0 })
    expect(v.soundOn).toBe(true)
    expect(v.soundVolume).toBeCloseTo(0.75 * (3 / 9))
  })
})

describe("the truck's exit past its hull (FUN_00537fc0)", () => {
  /** A hull 100 × 60 round the truck's point. */
  const hull: [number, number][] = [
    [-50, -30],
    [50, -30],
    [50, 30],
    [-50, 30],
  ]

  it('takes the offset out to where it crosses the hull, plus the clearance', () => {
    const [x, y] = pastHull(hull, 0, 35, -30, 20)
    // Along (35, −30), the side y = −30 is met at (35, −30): 46.1 out, + 20.
    const reach = Math.hypot(35, 30) + 20
    expect(Math.hypot(x, y)).toBeCloseTo(reach)
    expect(Math.atan2(y, x)).toBeCloseTo(Math.atan2(-30, 35))
  })

  it('turns the hull by the angle first', () => {
    // Turned 90°, the offset (0, 60) meets the end x = 50 at y = 50.
    const [x, y] = pastHull(hull, 90, 0, 60, 20)
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(70)
  })

  it('an offset that does not reach the hull stays at the point', () => {
    expect(pastHull(hull, 0, 10, 0, 20)).toEqual([0, 0])
  })
})

describe("acPilotaje's impact and side (FUN_0051d9d0, CHIVABANDO)", () => {
  const seated = (params: CraftParams, ...ids: string[]) => {
    const c = createCraft(params, 1)
    ids.forEach((id, i) => (c.occupants[i] = id))
    c.pilot = ids[0] ?? null
    return c
  }

  it('shares it out (.REPARTEIMPACTO): power / n to each but the pilot, who gets it only if alone', () => {
    expect(shareImpact(seated(ZODIAC, 'M', 'C'), 100)).toEqual([{ unit: 'C', power: 50 }])
    expect(shareImpact(seated(ZODIAC, 'M', 'C', 'B'), 100)).toEqual([
      { unit: 'C', power: 33 },
      { unit: 'B', power: 33 },
    ])
    expect(shareImpact(seated(ZODIAC, 'M'), 100)).toEqual([{ unit: 'M', power: 100 }])
    expect(shareImpact(seated(ZODIAC), 100)).toEqual([])
    expect(shareImpact(seated({ ...ZODIAC, sharesImpact: false }, 'M', 'C'), 100)).toEqual([])
  })

  it('takes the side of who gets in with CHIVABANDO; gives it back when empty only with NOSIGUECHIVANDO', () => {
    const keeps = createCraft(ZODIAC, 1)
    expect(keeps.side).toBe(1)
    sideOnEntry(keeps, 2)
    expect(keeps.side).toBe(2)
    sideOnExit(keeps)
    expect(keeps.side).toBe(2)
    const back = createCraft({ ...ZODIAC, givesSideBack: true }, 1)
    sideOnEntry(back, 2)
    back.occupants[0] = 'M'
    sideOnExit(back)
    expect(back.side).toBe(2)
    back.occupants[0] = null
    sideOnExit(back)
    expect(back.side).toBe(1)
    const none = createCraft({ ...ZODIAC, takesSide: false }, 1)
    sideOnEntry(none, 2)
    expect(none.side).toBe(1)
  })
})
