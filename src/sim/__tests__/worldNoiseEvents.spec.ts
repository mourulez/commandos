// The two channels in the world: the noises the shots and the explosions leave for the ears, and
// the mission's events, with consumers of these tests (the real ones are SOL-01, SOL-03, FLU-01).

import { describe, expect, it } from 'vitest'

import {
  HOUSE_BLAST_TYPE,
  HOUSE_IMPACTS,
  hitDestructible,
  impactCounts,
  RUIN,
  type DestructibleInit,
} from '../destructible'
import { IMPACT } from '../explosion'
import type { EventConsumer, MissionEvent } from '../missionEvents'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { heardNoises } from '../noise'
import { impactBarrel } from '../objects'
import {
  bulletShot,
  commandoBullet,
  nestBullet,
  PISTOL_SHOT,
  RIFLE_SHOT,
  SOLDIER_PISTOL_SHOT,
} from '../shot'
import { type Behaviour, KNIFE_IMPACT, World, type UnitInit, type WorldOptions } from '../world'
import { shotSink } from '../world/impacts/shots'
import type { Sim } from '../world/internals'
import { armed, barrel, BERET, beret, run, soldier, until } from './fixtures'

const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
const mesh = buildNavMesh(gridSec(cells, 10, 3))
const world = (units: UnitInit[], options: WorldOptions = {}) => new World(mesh, units, options)

const pistol = (w: World, target?: { x: number; y: number; unit: string | null }) =>
  w.command({
    type: 'verb',
    unit: 'A',
    verb: 'PISTOLA',
    target: target && { ...target, object: null },
  })

/** A piece of a bridge, as BOQUETE_PUENTE of MAPA0010: a house that sends EXP0. */
const bridge = (
  id: string,
  x: number,
  extra: Partial<DestructibleInit> = {},
): DestructibleInit => ({
  id,
  kind: 'house',
  x,
  y: 150,
  z: 0,
  volume: { kind: 'cylinder', radius: 10, height: 40 },
  counts: impactCounts(HOUSE_IMPACTS),
  burnTime: 20,
  swaps: [],
  flamePoly: null,
  flameCount: 0,
  blast: { type: HOUSE_BLAST_TYPE, radius: 100, power: 200 },
  burst: null,
  loop: null,
  soundAt: [x, 150],
  ...extra,
})

describe("the noises in the world's tick", () => {
  const shooting = () => {
    const w = world([beret(150, 150, 'A', armed(BERET)), soldier('S', 350)])
    pistol(w)
    run(w, 7)
    return w
  }

  it('a pistol shot that hits: PIPA where it leaves from, by who fires it, for two ticks', () => {
    const w = shooting()
    expect(w.noises).toEqual([])
    pistol(w, { x: 350, y: 150, unit: 'S' })
    until(w, () => w.noises.length > 0, 20)
    const a = w.unit('A')!
    expect(w.noises).toEqual([
      {
        kind: 3,
        code: 'PIPA',
        by: 'A',
        at: [a.x, a.y, a.z + a.height],
        sector: a.sector,
        age: 1,
      },
    ])
    w.step()
    expect(w.noises).toEqual([])
  })

  it('who listens in its turn hears it in the tick after, and no more', () => {
    const heard: [number, string[]][] = []
    // The behaviours go before the objects: it cannot hear the barrel in the tick it blows up in.
    const listener: UnitInit & { behaviour: Behaviour } = {
      ...soldier('E', 850),
      behaviour: {
        tick: (_, on) => {
          if (on.noises.length > 0) heard.push([on.tick, heardNoises(on).map((n) => n.code)])
        },
      },
    }
    const w = world([listener], { objects: [barrel('BARRIL1', 250)] })
    run(w, 3)
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    const made = w.tick
    run(w, 5)
    expect(heard).toEqual([[made + 1, ['XPLO']]])
  })

  it("the shot's sector is the shooter's, not the one under the muzzle", () => {
    const w = shooting()
    const a = w.unit('A')!
    // On the edge of two sectors, the point of the shot can be over the other one.
    a.sector = 1
    shotSink(w as Sim).noise!({ kind: 3, code: 'PIPA', by: 'A', at: [250, 150, 40] }, 'muzzle')
    shotSink(w as Sim).noise!({ kind: 3, code: 'PING', by: 'A', at: [250, 150, 0] }, 'end')
    expect(w.noises.map((n) => [n.code, n.sector])).toEqual([
      ['PIPA', 1],
      ['PING', 12],
    ])
  })

  it('one that hits nobody also makes PING where it ends, first', () => {
    const w = shooting()
    pistol(w, { x: 250, y: 50, unit: null })
    until(w, () => w.noises.length > 0, 20)
    expect(heardNoises(w).map((n) => [n.code, n.kind, n.by])).toEqual([
      ['PING', 3, 'A'],
      ['PIPA', 3, 'A'],
    ])
    expect(w.noises[0]!.at.slice(0, 2)).toEqual([250, 50])
    expect(w.noises[0]!.sector).toBe(2)
    expect(w.noises[1]!.sector).toBe(w.unit('A')!.sector)
  })

  it("PING is the commandos' pistol's and the nest's with a commando at it, nobody else's", () => {
    const [from, to] = [
      [50, 50, 40],
      [250, 50, 0],
    ] as const
    const gun = { id: 'N', sector: 0 }
    expect(nestBullet(mesh, null, gun, from, to, [])).toMatchObject({ ping: true, noise: null })
    expect(commandoBullet(mesh, null, gun, from, to).ping).toBe(false)
    expect(bulletShot(mesh, null, gun, from, 0, 200, [0, 0], 0).ping).toBe(false)
    expect([PISTOL_SHOT, RIFLE_SHOT, SOLDIER_PISTOL_SHOT].map((s) => s.ping)).toEqual([
      true,
      false,
      false,
    ])
  })

  it('a barrel that blows up makes XPLO; a house that burns, none', () => {
    const w = world([], { objects: [barrel('BARRIL1', 250)], destructibles: [bridge('P', 850)] })
    hitDestructible(w.destructibles[0]!, IMPACT.bomb, null)
    impactBarrel(w.object('BARRIL1')!, IMPACT.shot)
    w.step()
    expect(w.noises).toEqual([
      { kind: 3, code: 'XPLO', by: 'BARRIL1', at: [250, 150, 0], sector: 12, age: 1 },
    ])
  })
})

describe("the mission's events in the world's tick", () => {
  it('a character that dies is told once, when it has fallen, and the next tick empties it', () => {
    const got: [number, MissionEvent][] = []
    const w = world([soldier('S', 350)], { eventConsumers: [(e, on) => got.push([on.tick, e])] })
    w.impact(w.unit('S')!, { ...KNIFE_IMPACT, from: 'A' })
    until(w, () => w.events.length > 0, 40)
    expect(w.unit('S')!.death?.phase).toBe('body')
    expect(w.events).toEqual([{ type: 'dead', who: 'S' }])
    // Handed out within the tick.
    expect(got).toEqual([[w.tick - 1, { type: 'dead', who: 'S' }]])
    w.step()
    expect(w.events).toEqual([])
    run(w, 20)
    expect(got).toHaveLength(1)
  })

  it('.EVENTO goes out as it starts to burn, before its explosion; then dead; then destroyed', () => {
    const energies: (number | undefined)[] = []
    const w = world([soldier('S', 420)], {
      destructibles: [
        bridge('BOQUETE_PUENTE', 350, {
          event: 'EXP0',
          blast: { type: 7, radius: 100, power: 30 },
        }),
      ],
      eventConsumers: [(_, on) => energies.push(on.unit('S')!.energy?.current)],
    })
    const d = w.destructibles[0]!
    hitDestructible(d, IMPACT.bomb, null)
    w.step()
    expect(w.events).toEqual([
      { type: 'code', code: 'EXP0', alarm: false, from: 'BOQUETE_PUENTE' },
      { type: 'dead', who: 'BOQUETE_PUENTE' },
    ])
    expect(energies).toEqual([100, 70])
    w.step()
    expect(w.events).toEqual([])
    until(w, () => w.events.length > 0, 60)
    expect(d.state).toBe(RUIN.ruined)
    expect(w.events).toEqual([{ type: 'destroyed', who: 'BOQUETE_PUENTE' }])
  })

  it('goes out with no explosion too (.RADIO 0)', () => {
    const w = world([], { destructibles: [bridge('P', 350, { event: 'EXP1', blast: null })] })
    hitDestructible(w.destructibles[0]!, IMPACT.bomb, null)
    w.step()
    expect(w.events[0]).toMatchObject({ type: 'code', code: 'EXP1' })
  })

  it('an event sent while another is handed out gets to everyone in the same tick, first', () => {
    const log: string[] = []
    const reader =
      (name: string): EventConsumer =>
      (e) =>
        log.push(`${name}:${e.type === 'code' ? e.code : e.type}`)
    const script: EventConsumer = (e, on) => {
      reader('script')(e, on)
      if (e.type === 'code' && e.code === 'EXP0')
        on.emitEvent({ type: 'code', code: 'REXT', alarm: false, from: null })
    }
    const w = world([], {
      destructibles: [bridge('P', 350, { event: 'EXP0' })],
      eventConsumers: [script, reader('objectives')],
    })
    hitDestructible(w.destructibles[0]!, IMPACT.bomb, null)
    w.step()
    expect(log).toEqual([
      'script:EXP0',
      'script:REXT',
      'objectives:REXT',
      'objectives:EXP0',
      'script:dead',
      'objectives:dead',
    ])
    expect(w.events.map((e) => (e.type === 'code' ? e.code : e.type))).toEqual([
      'EXP0',
      'REXT',
      'dead',
    ])
  })

  it('what a consumer orders takes effect in the same tick', () => {
    const w = world([soldier('S', 850)], {
      destructibles: [bridge('P', 350, { event: 'EXP0' })],
      eventConsumers: [
        (e, on) => {
          if (e.type === 'code') on.order({ type: 'face', unit: 'S', angle: 90 })
        },
      ],
    })
    hitDestructible(w.destructibles[0]!, IMPACT.bomb, null)
    w.step()
    expect(w.unit('S')!.turnTo).toBe(90)
  })
})

describe('both channels', () => {
  it('are plain data, and the same run gives the same ones in the same order', () => {
    const play = () => {
      const trace: string[] = []
      const w = world([beret(150, 150, 'A', armed(BERET)), soldier('S', 420)], {
        objects: [barrel('BARRIL1', 350)],
        destructibles: [bridge('P', 420, { event: 'EXP0' })],
      })
      pistol(w)
      run(w, 7)
      w.command({
        type: 'verb',
        unit: 'A',
        verb: 'PISTOLA',
        target: { x: 350, y: 150, unit: null, object: 'BARRIL1' },
      })
      for (let i = 0; i < 80; i++) {
        w.step()
        const now = { noises: w.noises, lasting: w.lastingNoises, events: w.events }
        expect(JSON.parse(JSON.stringify(now))).toEqual(now)
        trace.push(JSON.stringify(now))
      }
      return trace
    }
    const trace = play()
    for (const said of ['PIPA', 'XPLO', 'EXP0', '"who":"S"', 'destroyed'])
      expect(trace.some((t) => t.includes(said))).toBe(true)
    expect(play()).toEqual(trace)
  })
})
