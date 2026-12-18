import { describe, expect, it } from 'vitest'

import { impactCounts, RUIN } from '../destructible'
import { IMPACT } from '../explosion'
import {
  createWreck,
  hitWreck,
  stepWreck,
  VEHICLE_BLAST_TYPE,
  VEHICLE_IMPACTS,
  WRECK_DEFAULTS,
  type WreckBody,
  type WreckInit,
} from '../wreck'

/** CAMION_V.MAC's acExplotaVeh: `.RADIO 200 .DANO 180 .TIEMPO 200 .SONFIS XPLO` and its impacts. */
const TRUCK: WreckInit = {
  counts: impactCounts(VEHICLE_IMPACTS, {
    ATROPELLO: 1,
    DISPARO: 30,
    BOMBA: 1,
    PEPINAZOTANQUE: 1,
    EXPLOSIONMENOR: 1,
  }),
  blast: { type: VEHICLE_BLAST_TYPE, radius: 200, power: 180 },
  burnTime: 200,
  burst: 'XPLO',
  loop: WRECK_DEFAULTS.loop,
  wreckSequence: WRECK_DEFAULTS.wreckSequence,
  flameAnim: WRECK_DEFAULTS.flameAnim,
  flameSequence: WRECK_DEFAULTS.flameSequence,
}

/** The truck's hull at (1000, 300), facing south (90°): 160 × 60, 41 high. */
const BODY: WreckBody = {
  x: 1000,
  y: 300,
  z: 10,
  angle: 90,
  height: 41,
  hull: [
    [70, 30],
    [-90, 30],
    [-90, -30],
    [70, -30],
  ],
  radius: Math.hypot(90, 30),
}

describe('a vehicle that blows up (acExplotaVeh)', () => {
  it('takes 30 shots, one bomb or one minor explosion; a knife, a fire or its own blast do nothing', () => {
    const w = createWreck('CAMION', TRUCK)
    for (let i = 0; i < 29; i++) expect(hitWreck(w, IMPACT.shot, 'A')).toBe(false)
    expect(hitWreck(w, IMPACT.knife, 'A')).toBe(false)
    expect(hitWreck(w, IMPACT.fire, 'A')).toBe(false)
    expect(hitWreck(w, IMPACT.bomb, 'CAMION')).toBe(false)
    expect(w.state).toBe(RUIN.standing)
    expect(hitWreck(w, IMPACT.shot, 'A')).toBe(true)
    expect(w.state).toBe(RUIN.burning)
    expect(hitWreck(w, IMPACT.bomb, null)).toBe(false)
    for (const type of [IMPACT.bomb, IMPACT.minorBlast, IMPACT.tankShell, IMPACT.runOver]) {
      const other = createWreck('CAMION', TRUCK)
      expect(hitWreck(other, type, null)).toBe(true)
    }
    // A house's or a tree's explosion does not count for it.
    const other = createWreck('CAMION', TRUCK)
    expect(hitWreck(other, IMPACT.vehicleBlast, null)).toBe(false)
    expect(hitWreck(other, IMPACT.houseBlast, null)).toBe(false)
  })

  it('starts, shows its wreck 4 ticks into its fire, burns 200 ticks and is put out', () => {
    const w = createWreck('CAMION', TRUCK)
    expect(stepWreck(w, BODY)).toEqual({ started: false, wrecked: false, flames: [] })
    hitWreck(w, IMPACT.bomb, null)
    const ticks: { started: boolean; wrecked: boolean }[] = []
    while (w.state === RUIN.burning) {
      const { started, wrecked } = stepWreck(w, BODY)
      ticks.push({ started, wrecked })
    }
    expect(w.state).toBe(RUIN.ruined)
    // The start, 200 of fire, the end.
    expect(ticks).toHaveLength(202)
    expect(ticks.findIndex((t) => t.started)).toBe(0)
    expect(ticks.filter((t) => t.started)).toHaveLength(1)
    // The fire's 5th tick, with the counter at 200 − 4.
    expect(ticks.findIndex((t) => t.wrecked)).toBe(5)
    expect(ticks.filter((t) => t.wrecked)).toHaveLength(1)
    expect(w.sound).toBeNull()
  })

  it('plays its loop, which fades in the last 9 ticks of its fire', () => {
    const w = createWreck('CAMION', TRUCK)
    hitWreck(w, IMPACT.bomb, null)
    stepWreck(w, BODY)
    expect(w.sound).toEqual({ effect: 'YAMA', volume: 0.75 })
    while (w.counter > 8) stepWreck(w, BODY)
    stepWreck(w, BODY)
    expect(w.sound!.volume).toBeCloseTo(8 * 0.09375)
  })

  it('lights flames between the corners of its hull, turned by its angle, between 5 and its height up', () => {
    const w = createWreck('CAMION', TRUCK)
    hitWreck(w, IMPACT.bomb, null)
    const flames = []
    while (w.state === RUIN.burning) flames.push(...stepWreck(w, BODY).flames)
    expect(flames.length).toBeGreaterThan(100)
    // Facing south: the hull spans x 970–1030 and y 210–370 (2 further down the map).
    for (const [x, y, z] of flames) {
      expect(x).toBeGreaterThanOrEqual(970 - 1e-9)
      expect(x).toBeLessThanOrEqual(1030 + 1e-9)
      expect(y).toBeGreaterThanOrEqual(212 - 1e-9)
      expect(y).toBeLessThanOrEqual(372 + 1e-9)
      expect(z).toBeGreaterThanOrEqual(15)
      expect(z).toBeLessThanOrEqual(51)
    }
  })

  it('is deterministic: the same name, the same flames', () => {
    const fire = () => {
      const w = createWreck('CAMION', TRUCK)
      hitWreck(w, IMPACT.bomb, null)
      const out = []
      while (w.state === RUIN.burning) out.push(stepWreck(w, BODY).flames)
      return out
    }
    expect(fire()).toEqual(fire())
  })
})
