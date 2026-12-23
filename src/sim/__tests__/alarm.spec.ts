// The general alarm (docs/motor/alarma.md): its sensors, the siren and who its codes are for.

import { describe, expect, it } from 'vitest'

import {
  type AlarmInit,
  createSiren,
  MAX_REACTING,
  NO_ALARM,
  SIREN_VOLUME,
  startSiren,
  stepSiren,
} from '../alarm'
import { impactCounts, HOUSE_BLAST_TYPE, HOUSE_IMPACTS, hitDestructible } from '../destructible'
import { IMPACT } from '../explosion'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { addNoise, NOISE, type NoiseCode, type NoiseKind, startNoise } from '../noise'
import { impactBarrel } from '../objects'
import type { Squad } from '../squad'
import { type Behaviour, World, type UnitInit, type WorldOptions } from '../world'
import { barrel, beret, run, soldier, SOLDIER_VISION } from './fixtures'

// Ten cells by three; the camp is the first two columns of the middle row (sectors 10 and 11).
const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
const mesh = buildNavMesh(gridSec(cells, 10, 3))
const CAMP = new Set([10, 11])
const camp = { zone: 'CAMP', code: 'RINT', sectors: CAMP }

const world = (alarm: Partial<AlarmInit>, units: UnitInit[] = [], options: WorldOptions = {}) =>
  new World(mesh, units, { ...options, alarm: { ...NO_ALARM, ...alarm } })

/** A noise at x, in the middle row. */
const noise = (x: number, kind: NoiseKind = NOISE.danger, code: NoiseCode = 'FUSL') => ({
  kind,
  code,
  by: 'X',
  at: [x, 150, 0] as [number, number, number],
  sector: 10 + Math.floor(x / 100),
})
const codes = (w: World) =>
  w.events.flatMap((e) => (e.type === 'code' ? [`${e.code} ${e.from} ${e.alarm}`] : []))

describe('the siren', () => {
  it('starts at 0.75, fades for 500 ticks and never sounds again', () => {
    const siren = createSiren()
    stepSiren(siren)
    expect(siren).toEqual({ ready: true, sounding: false, volume: 0 })
    startSiren(siren)
    expect(siren).toEqual({ ready: false, sounding: true, volume: SIREN_VOLUME })
    let ticks = 0
    let last = siren.volume
    while (siren.sounding) {
      stepSiren(siren)
      ticks++
      expect(siren.volume).toBeLessThan(last)
      last = siren.volume
    }
    expect([ticks, siren.volume]).toEqual([500, 0])
    startSiren(siren)
    expect(siren.sounding).toBe(false)
  })
})

describe("the zones' sensors of noises", () => {
  it('a noise of danger in the zone sends its code in its tick and in the next, and the siren once', () => {
    const w = world({ sounds: [camp] })
    addNoise(w.noises, noise(150))
    w.step()
    expect(codes(w)).toEqual(['RINT CAMP true'])
    expect(w.siren).toMatchObject({ sounding: true, volume: SIREN_VOLUME })
    w.step()
    expect(codes(w)).toEqual(['RINT CAMP true'])
    // The second time it did not start again.
    expect(w.siren.volume).toBeLessThan(SIREN_VOLUME)
    w.step()
    expect(codes(w)).toEqual([])
    run(w, 497)
    expect(w.siren.sounding).toBe(true)
    w.step()
    expect(w.siren.sounding).toBe(false)
    addNoise(w.noises, noise(150))
    w.step()
    expect(codes(w)).toEqual(['RINT CAMP true'])
    expect(w.siren.sounding).toBe(false)
  })

  it('nothing outside the zone, off the mesh, or of another kind', () => {
    const w = world({ sounds: [camp, { ...camp, zone: 'EMPTY', sectors: new Set() }] })
    addNoise(w.noises, noise(250))
    addNoise(w.noises, { ...noise(150), sector: -1 })
    addNoise(w.noises, noise(150, NOISE.attention, 'ALTO'))
    addNoise(w.noises, noise(150, NOISE.ambient, 'XPLO'))
    run(w, 2)
    expect(codes(w)).toEqual([])
    expect(w.siren.ready).toBe(true)
  })

  it('one that lasts, every tick; two zones with the sector, both, in order', () => {
    const other = { zone: 'ALL', code: 'REXT', sectors: new Set([10]) }
    const w = world({ sounds: [camp, other] })
    startNoise(w.lastingNoises, noise(50, NOISE.danger, 'MET1'))
    for (let i = 0; i < 4; i++) {
      w.step()
      expect(codes(w)).toEqual(['RINT CAMP true', 'REXT ALL true'])
    }
  })
})

describe("the zones' sensors of explosions", () => {
  const house = (x: number) => ({
    id: 'HOUSE',
    kind: 'house' as const,
    x,
    y: 150,
    z: 0,
    volume: { kind: 'cylinder' as const, radius: 10, height: 40 },
    counts: impactCounts(HOUSE_IMPACTS),
    burnTime: 20,
    swaps: [],
    flamePoly: null,
    flameCount: 0,
    blast: { type: HOUSE_BLAST_TYPE, radius: 100, power: 200 },
    burst: null,
    loop: null,
    soundAt: [x, 150] as const,
  })

  it.each([
    ['in', 150, ['RINT CAMP true']],
    ['outside', 450, []],
  ])("feel a house's explosion %s the zone, that makes no noise, once", (_, x, sent) => {
    const w = world({ explosions: [camp], sounds: [camp] }, [], { destructibles: [house(x)] })
    hitDestructible(w.destructibles[0]!, IMPACT.bomb, null)
    w.step()
    expect(codes(w)).toEqual(sent)
    expect(w.siren.sounding).toBe(sent.length > 0)
    w.step()
    expect(codes(w)).toEqual([])
  })

  it("a barrel's: before what it destroys, and its noise after", () => {
    const w = world({ explosions: [camp], sounds: [{ ...camp, code: 'SOND' }] }, [], {
      objects: [barrel('B', 150)],
    })
    impactBarrel(w.object('B')!, IMPACT.shot)
    w.step()
    expect(codes(w)).toEqual(['RINT CAMP true', 'SOND CAMP true'])
  })
})

describe('the elements that send a code', () => {
  const jail = { id: 'JAIL', kind: 'noise', code: 'REXT', ear: [550, 150] } as const

  it('acSensorSonido: each noise of danger it hears, by its radius, without the siren', () => {
    const w = world({ elements: [jail] })
    addNoise(w.noises, noise(200))
    addNoise(w.noises, noise(960, NOISE.attention, 'ALTO'))
    w.step()
    expect(codes(w)).toEqual(['REXT JAIL false'])
    addNoise(w.noises, noise(900))
    w.step()
    expect(codes(w)).toEqual(['REXT JAIL false', 'REXT JAIL false'])
    expect(w.siren.ready).toBe(true)
    run(w, 2)
    // FUSL is heard at under 400.
    addNoise(w.noises, noise(150))
    w.step()
    expect(codes(w)).toEqual([])
  })

  it('hears no more once its house has fallen; nor does one without an ear', () => {
    const w = world({ elements: [{ ...jail, ear: null }] })
    addNoise(w.noises, noise(500))
    w.step()
    expect(codes(w)).toEqual([])
    const falls = world({ elements: [jail] }, [], {
      houses: [{ id: 'JAIL', entry: [550, 150, 0], exit: [550, 150, 0], falls: 'TILES' }],
      destructibles: [
        {
          id: 'TILES',
          kind: 'house',
          x: 550,
          y: 150,
          z: 0,
          volume: { kind: 'cylinder', radius: 10, height: 40 },
          counts: impactCounts(HOUSE_IMPACTS),
          burnTime: 20,
          swaps: [],
          flamePoly: null,
          flameCount: 0,
          blast: null,
          burst: null,
          loop: null,
          soundAt: [550, 150],
        },
      ],
      objects: [barrel('B', 520)],
    })
    impactBarrel(falls.object('B')!, IMPACT.shot)
    falls.step()
    expect(falls.houseStands('JAIL')).toBe(false)
    addNoise(falls.noises, noise(500))
    falls.step()
    expect(codes(falls)).toEqual([])
  })

  it('acBuscaAyuda: only once, with a noise or on seeing a commando', () => {
    const rider = { id: 'R', kind: 'help', code: 'RAYU', ear: null } as const
    const heard = world({ elements: [rider] }, [soldier('R', 550, 150, { ears: true })])
    addNoise(heard.noises, noise(300))
    heard.step()
    expect(codes(heard)).toEqual(['RAYU R false'])
    addNoise(heard.noises, noise(300))
    heard.step()
    expect(codes(heard)).toEqual([])

    const watch = { sweep: 0, period: 100, elliptic: true }
    const looks = { vision: SOLDIER_VISION, watch, ears: true }
    const saw = world({ elements: [rider] }, [soldier('R', 550, 150, looks), beret(450)])
    saw.step()
    expect(codes(saw)).toEqual(['RAYU R false'])
    saw.step()
    expect(codes(saw)).toEqual([])
  })
})

describe('who the codes are for (FUN_004650b0)', () => {
  /** A behaviour that writes down what it is told. */
  const listener = (log: string[]): Behaviour => ({
    tick: () => {},
    memory: null,
    react: (code, u) => log.push(`react ${u.id} ${code}`),
    exitHome: (u) => log.push(`exit ${u.id}`),
  })

  it('the consumers, each patrol (first its exit) and the elements; the exact code', () => {
    const log: string[] = []
    const behaviour = listener(log)
    const ids = ['T', 'E', 'P#0', 'Q#0']
    const w = world(
      {
        sounds: [camp],
        patrols: [
          { corporal: 'P#0', exitHome: ['RINT'], react: ['REXT', 'RINT'] },
          { corporal: 'Q#0', exitHome: ['REXT'], react: ['rint'] },
          { corporal: 'NOBODY', exitHome: ['RINT'], react: [] },
        ],
        reacting: [
          { id: 'E', codes: ['RINT'] },
          { id: 'T', codes: ['REXT'] },
        ],
      },
      ids.map((id, i) => soldier(id, 350 + 100 * i, 150, { behaviour })),
      { eventConsumers: [(e) => log.push(`script ${e.type}`)] },
    )
    addNoise(w.noises, noise(150))
    w.step()
    expect(log).toEqual(['script code', 'exit P#0', 'react P#0 RINT', 'react E RINT'])
  })

  it("a patrol's corporal of now, not the one it started with (FUN_004666c0)", () => {
    const log: string[] = []
    const squad = { corporal: 'P#1' } as Squad
    const w = world(
      { patrols: [{ corporal: 'P#0', exitHome: ['RINT'], react: ['RINT'] }] },
      ['P#0', 'P#1'].map((id, i) =>
        soldier(id, 350 + 100 * i, 150, { behaviour: { ...listener(log), squad } }),
      ),
    )
    w.emitEvent({ type: 'code', code: 'RINT', alarm: false, from: null })
    expect(log).toEqual(['exit P#1', 'react P#1 RINT'])
  })

  it(`only the first ${MAX_REACTING} elements with .REACTIVIDADES`, () => {
    const log: string[] = []
    const all = Array.from({ length: MAX_REACTING + 2 }, (_, i) => `E${i}`)
    const w = world(
      { reacting: all.map((id) => ({ id, codes: ['RINT'] })) },
      all.map((id, i) => soldier(id, 40 * i + 40, 150, { behaviour: listener(log) })),
    )
    w.emitEvent({ type: 'code', code: 'RINT', alarm: false, from: null })
    expect(log).toHaveLength(MAX_REACTING)
    expect(log[MAX_REACTING - 1]).toBe(`react E${MAX_REACTING - 1} RINT`)
  })
})

describe('a save', () => {
  it('keeps the siren and who has already asked for help', () => {
    const fresh = () =>
      world({ sounds: [camp], elements: [{ id: 'R', kind: 'help', code: 'RAYU', ear: null }] }, [
        soldier('R', 350, 150, { ears: true }),
      ])
    const w = fresh()
    addNoise(w.noises, noise(150))
    run(w, 100)
    const other = fresh()
    other.restore(JSON.parse(JSON.stringify(w.dump())))
    expect(other.siren).toEqual(w.siren)
    expect(other.siren.sounding).toBe(true)
    for (let i = 0; i < 410; i++) {
      if (i === 5) for (const it of [w, other]) addNoise(it.noises, noise(150))
      for (const it of [w, other]) it.step()
      expect(other.siren).toEqual(w.siren)
      expect(codes(other)).toEqual(codes(w))
      expect(codes(other)).not.toContain('RAYU R false')
    }
    expect(other.siren.sounding).toBe(false)
  })
})
