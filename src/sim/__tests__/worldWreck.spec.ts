import { describe, expect, it } from 'vitest'

import { CRAFT_TYPE, CRAFT_USE, type CraftParams } from '../craft'
import { impactCounts, RUIN } from '../destructible'
import { IMPACT } from '../explosion'
import { impactBarrel, type ObjectInit } from '../objects'
import type { VerbTarget } from '../verbAction'
import type { KitInput } from '../verbs'
import { GUN_STATE, type World } from '../world'
import { hitWreck, VEHICLE_BLAST_TYPE, VEHICLE_IMPACTS, WRECK_DEFAULTS } from '../wreck'
import { armed, barrel, BERET, beret, run, seq, soldier, until, world } from './fixtures'

/** The truck's hull (`.VOLCOLISION POLY`, CAMION_V.MAC): 160 × 60 round its point. */
const HULL: [number, number][] = [
  [70, 30],
  [-90, 30],
  [-90, -30],
  [70, -30],
]

const CRAFT: CraftParams = {
  type: CRAFT_TYPE.land,
  normalSpeed: 5,
  fastSpeed: 10,
  canShoot: false,
  toLand: false,
  seats: [
    { entry: [35, -30, 0], drawn: false, animation: null, angle: 0, exitAngle: 0 },
    { entry: [35, 30, 0], drawn: false, animation: null, angle: 0, exitAngle: 0 },
  ],
  sharesImpact: false,
  takesSide: false,
  givesSideBack: false,
  runsOver: true,
  force: 150,
  open: false,
  motor: {
    kind: 'car',
    maxSpeed: 5,
    radius: Math.hypot(90, 30),
    hull: HULL,
    sequence: 'ANDAR',
    sound: 'CAMN',
    reverseAngle: 110,
  },
}

/** CAMION_V.MAC: its acPilotaje and its acExplotaVeh, at (600, 150) facing east. */
const truck = (): ObjectInit => ({
  id: 'CAMION',
  kind: 'vehicle',
  macro: 'CAMION_V',
  anim: 'CAMION',
  sequences: {
    ANDAR: seq('ANDAR', 1, 0, 0),
    EXPLOTADO: seq('EXPLOTADO', 1, 0, 0, false),
    EXPL_SOLIDA2: seq('EXPL_SOLIDA2', 11, 0, 11, false),
    ...Object.fromEntries(
      [1, 2, 3, 4, 5].map((n) => [`EXPLOSIONPIECE${n}`, seq(`EXPLOSIONPIECE${n}`, 1, 0, 0)]),
    ),
  },
  radius: Math.hypot(90, 30),
  height: 41,
  holder: null,
  x: 600,
  y: 150,
  angle: 0,
  craft: CRAFT,
  wreck: {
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
  },
})

/** The driver of MAPA0000: he gets into the land vehicles. */
const DRIVER: KitInput = {
  items: [{ token: 'IT_MANO', available: true }],
  actions: ['auGoto', 'auUsar', 'auUsarVehiculo'].map((name) => ({ name, charisma: 200 })),
}
const driver = (x: number) => ({
  ...beret(x, 150, 'D', DRIVER),
  rider: { skills: CRAFT_TYPE.land, use: CRAFT_USE.land },
})

const state = (w: World) => w.object('CAMION')!.wreck!.state

describe('the truck blows up (acExplotaVeh)', () => {
  it('with the 30th pistol shot', () => {
    const w = world([beret(400, 150, 'A', armed(BERET))], [truck()])
    w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA' })
    run(w, 7)
    const target: VerbTarget = { x: 600, y: 150, unit: null, object: 'CAMION' }
    const shots = () => w.object('CAMION')!.wreck!.left[IMPACT.shot]
    // Each shot once the last one has cooled down.
    const ready = () => until(w, () => w.unit('A')!.verb?.state === GUN_STATE.out, 60)
    for (let i = 0; i < 29; i++) {
      const before = shots()
      ready()
      w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA', target })
      until(w, () => shots() !== before, 60)
    }
    expect(shots()).toBe(1)
    expect(state(w)).toBe(RUIN.standing)
    expect(w.lastShot).toMatchObject({ target: 'CAMION', outcome: 'hit' })
    ready()
    w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA', target })
    until(w, () => state(w) !== RUIN.standing, 60)
    expect(state(w)).toBe(RUIN.burning)
  })

  it('and from its first tick the weapons do not find it: a shot at it is one at the ground', () => {
    // Out of reach of its explosion.
    const w = world([beret(310, 150, 'A', armed(BERET))], [truck()])
    w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA' })
    run(w, 7)
    const wreck = w.object('CAMION')!.wreck!
    hitWreck(wreck, IMPACT.bomb, null)
    run(w, 1)
    expect(wreck).toMatchObject({ state: RUIN.burning, step: 2, wrecked: false })
    const target: VerbTarget = { x: 600, y: 150, unit: null, object: 'CAMION' }
    w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA', target })
    until(w, () => w.lastShot !== null, 60)
    expect(w.lastShot).toMatchObject({ shooter: 'A', target: null, outcome: 'miss' })
  })

  it("with a barrel's explosion next to it: XPLO, its own explosion, its wreck and its flames", () => {
    const w = world(
      [soldier('S1', 450, 150), soldier('S2', 900, 250)],
      [truck(), barrel('BARRIL1', 720)],
    )
    const camion = w.object('CAMION')!
    run(w, 2)
    w.takeSounds()
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    until(w, () => state(w) === RUIN.burning, 10)
    // Nobody gets into it, and its motor is quiet.
    expect(w.canUse('S1', 'CAMION')).toBe(false)
    expect(camion.sound).toBeNull()
    w.takeSounds()
    w.step()
    // Its start: XPLO at its place, its fire's loop; its explosion (200, 180, EXPLOTAVEH) kills the
    // soldier 150 away, not the one 316 away.
    expect(w.takeSounds()).toContainEqual({ effect: 'XPLO', volume: 0.75, at: [600, 150] })
    expect(camion.sound).toEqual({ effect: 'YAMA', volume: 0.75 })
    expect(w.unit('S1')!.death).not.toBeNull()
    expect(w.unit('S2')!.death).toBeNull()
    // The fire's 5th tick shows the wreck.
    run(w, 4)
    expect(camion.sequence).toBe('ANDAR')
    expect(w.debris).toEqual([])
    w.step()
    expect(camion.sequence).toBe('EXPLOTADO')
    // With it, 10 pieces of its ANM (FUN_00483990(bicho, 10, 20)) round it, that stay.
    expect(w.debris.map((d) => d.sequence.slice(-1)).join('')).toBe('2345123451')
    for (const d of w.debris) {
      expect(d).toMatchObject({ anim: 'CAMION', fleeting: false, moving: true })
      expect(Math.abs(d.x - 600)).toBeLessThanOrEqual(10)
      expect(Math.abs(d.y - 150)).toBeLessThanOrEqual(10)
    }
    // Its flames, GRNDEXPL's EXPL_SOLIDA2, each for its 11 ticks: elements, sorted with the map.
    const flames = w.flashes.filter((f) => f.id.startsWith('CAMION:LL:'))
    expect(flames.length).toBeGreaterThan(0)
    expect(flames[0]).toMatchObject({
      anim: 'GRNDEXPL',
      sequence: 'EXPL_SOLIDA2',
      ticks: 11,
      element: true,
    })
    until(w, () => state(w) === RUIN.ruined, 300)
    expect(state(w)).toBe(RUIN.ruined)
    expect(camion.sound).toBeNull()
    // Its pieces lie on the ground; the ones that flew off this map (300 high) went with no sector.
    expect(w.debris.length).toBeGreaterThan(0)
    for (const d of w.debris) expect(d).toMatchObject({ moving: false, gone: false, z: 0 })
    // The wreck stays where it was, and nobody drives it.
    expect([camion.x, camion.y]).toEqual([600, 150])
    expect(w.canUse('S1', 'CAMION')).toBe(false)
  })

  it('tells the mission it is dead as it starts to burn, and destroyed when the fire is over', () => {
    const w = world([], [truck(), barrel('BARRIL1', 720)])
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    until(w, () => state(w) === RUIN.burning, 10)
    expect(w.events).toEqual([])
    w.step()
    expect(w.events).toEqual([{ type: 'dead', who: 'CAMION' }])
    w.step()
    expect(w.events).toEqual([])
    until(w, () => w.events.length > 0, 300)
    expect(state(w)).toBe(RUIN.ruined)
    expect(w.events).toEqual([{ type: 'destroyed', who: 'CAMION' }])
    w.step()
    expect(w.events).toEqual([])
  })

  it('its pieces throw sparks while they fly, on the screen, and they end after they stop', () => {
    const project = (x: number, y: number, z: number) => [x, y * 0.64 - z * 0.77] as const
    const w = world([], [truck(), barrel('BARRIL1', 720)], () => 0, { project })
    run(w, 2)
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    until(w, () => w.debris.length > 0, 20)
    // FUN_00483060(…, 1, 1, 0): sparks, and sorted in turn (not after the rest, as a house's).
    for (const d of w.debris) {
      expect(d.late).toBe(false)
      expect(d.sparks).toMatchObject({ on: true, free: 32 })
    }
    run(w, 3)
    const flying = w.debris.find((d) => d.moving && d.sparks)!
    expect(flying.sparks!.sparks.some((p) => p.live)).toBe(true)
    const [sx, sy] = project(flying.x, flying.y, flying.z)
    expect([flying.sparks!.x, flying.sparks!.y]).toEqual([Math.trunc(sx), Math.trunc(sy)])
    // Once every piece has stopped, their sparks die out and go.
    until(w, () => w.debris.every((d) => !d.moving), 300)
    run(w, 40)
    for (const d of w.debris) expect(d.sparks).toBeNull()
  })

  it('throws no sparks without the screen to put them on', () => {
    const w = world([], [truck(), barrel('BARRIL1', 720)])
    run(w, 2)
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    until(w, () => w.debris.length > 0, 20)
    for (const d of w.debris) expect(d.sparks).toBeNull()
  })

  it('stops where it is, with its driver inside, whom its explosion does not reach (not in the physics grid)', () => {
    const w = world([driver(400)], [truck(), barrel('BARRIL1', 720)])
    w.command({ type: 'use', unit: 'D', object: 'CAMION' })
    until(w, () => w.unit('D')!.aboard !== null)
    w.command({ type: 'moveTo', unit: 'D', x: 100, y: 150, run: false })
    run(w, 3)
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    until(w, () => state(w) === RUIN.burning, 10)
    const camion = w.object('CAMION')!
    const at = [camion.x, camion.y]
    run(w, 30)
    expect([camion.x, camion.y]).toEqual(at)
    const d = w.unit('D')!
    expect(d.death).toBeNull()
    expect(d.energy!.current).toBe(d.energy!.max)
    expect(d.aboard).not.toBeNull()
  })
})
