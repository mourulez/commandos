import { describe, expect, it } from 'vitest'

import type { Vec3 } from '../shot'
import {
  createTurret,
  stepTurret,
  TURRET_DEFAULTS,
  TURRET_STATE,
  turretAim,
  turretFacing,
  type TurretHost,
  type TurretParams,
  type TurretState,
} from '../turret'

/** The patrol boat's (LANCHA's acTorreta). */
const boatTurret: TurretParams = {
  ...TURRET_DEFAULTS,
  anim: 'TLANC',
  position: [0, 0, 12],
  reload: 5,
  sound: 'METL',
}

/** A vehicle at the origin facing `angle`, whose bursts last `bullets` ticks. */
function host(angle: number, bullets = 9) {
  const fired: { point: Vec3; arc: number; rounds: number }[] = []
  let left = 0
  const h: TurretHost & { fired: typeof fired; angle: number } = {
    x: 0,
    y: 0,
    z: 0,
    angle,
    fired,
    fire: (point, arc, rounds) => {
      fired.push({ point, arc, rounds })
      left = bullets
    },
    burstTick: () => --left > 0,
  }
  return h
}

/** Steps it until it lets out its burst (or `max` ticks): the facings on the way. */
function untilFired(t: TurretState, h: ReturnType<typeof host>, max = 100): number[] {
  const facings: number[] = []
  for (let i = 0; i < max && t.state !== TURRET_STATE.burst; i++) {
    stepTurret(t, h)
    facings.push(t.angle)
  }
  return facings
}

describe('createTurret (FUN_00534160, FUN_005343b0)', () => {
  it('rests facing as the vehicle, loaded; a crossed arc is swapped and remembered', () => {
    expect(createTurret(boatTurret, 235)).toMatchObject({
      state: TURRET_STATE.rest,
      angle: 235,
      left: 360,
      right: 0,
      crossed: false,
      reloadCount: 0,
      sequence: 'REPOSO',
      burst: null,
    })
    expect(createTurret({ ...boatTurret, left: 30, right: 300 }, 0)).toMatchObject({
      left: 300,
      right: 30,
      crossed: true,
    })
  })
})

describe('stepTurret (FUN_005354f0)', () => {
  it('turns 5° a tick the short way round, faces the point and lets out its burst', () => {
    const t = createTurret(boatTurret, 235)
    const h = host(235)
    turretAim(t, [100, 0, 40])
    const facings = untilFired(t, h)
    // Worked out (state 2), 25 steps of 5°, and the last tick on the point (state 1 → fire).
    expect(facings.slice(0, 4)).toEqual([235, 240, 245, 250])
    expect(facings).toHaveLength(27)
    expect(t.angle).toBe(0)
    expect(h.fired).toEqual([{ point: [100, 0, 40], arc: 15, rounds: 10 }])
    expect(t).toMatchObject({ sequence: 'METRALLETA', reloadCount: 5, rel: -235 })
  })

  it('the other way round too', () => {
    const t = createTurret(boatTurret, 90)
    const h = host(90)
    turretAim(t, [100, 0, 0])
    const facings = untilFired(t, h)
    expect(facings.slice(0, 3)).toEqual([90, 85, 80])
    expect(turretFacing(t)).toBe(0)
  })

  it('aims only at rest (MSGA_TORRETA_APUNTA)', () => {
    const t = createTurret(boatTurret, 0)
    turretAim(t, [100, 0, 0])
    turretAim(t, [0, 100, 0])
    expect(t.aim).toEqual([100, 0, 0])
  })

  it('rests after the burst, facing as the vehicle plus where it faced from it', () => {
    const t = createTurret(boatTurret, 0)
    const h = host(0, 9)
    turretAim(t, [0, 100, 0])
    untilFired(t, h)
    let ticks = 0
    while (t.state === TURRET_STATE.burst) {
      stepTurret(t, h)
      ticks++
    }
    expect(ticks).toBe(9)
    expect(t.sequence).toBe('REPOSO')
    h.angle = 30
    stepTurret(t, h)
    expect(t.angle).toBe(120)
  })

  it('still loading, it turns but does not fire, and rests again', () => {
    const t = createTurret({ ...boatTurret, reload: 50 }, 0)
    const h = host(0, 1)
    turretAim(t, [100, 0, 0])
    untilFired(t, h)
    stepTurret(t, h)
    turretAim(t, [0, 100, 0])
    untilFired(t, h, 30)
    expect(h.fired).toHaveLength(1)
    expect(t.state).toBe(TURRET_STATE.rest)
    expect(t.angle).toBe(90)
  })

  it('brings a point farther than 1000 in along the line', () => {
    const t = createTurret(boatTurret, 0)
    const h = host(0)
    turretAim(t, [3000, 0, 0])
    untilFired(t, h)
    expect(h.fired[0]!.point).toEqual([1000, 0, 0])
  })

  it('does not turn out of a limited arc', () => {
    const t = createTurret({ ...boatTurret, left: 60, right: 0 }, 0)
    const h = host(0)
    turretAim(t, [-100, 0, 0])
    stepTurret(t, h)
    expect(t.state).toBe(TURRET_STATE.rest)
    expect(h.fired).toEqual([])
  })
})
