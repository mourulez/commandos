import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { CRAFT_TYPE, CRAFT_USE, type CraftParams } from '../craft'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { RAFT, RAFT_SINK_ROW } from '../objects'
import { SMG_SOUND } from '../sound'
import { verbCount, verbVisible, type KitInput } from '../verbs'
import type { VerbTarget } from '../verbAction'
import { GUN_STATE, World, type Unit, type UnitInit } from '../world'
import { barrel, COMANDO, lines, MARINE, marine, run, seq, soldier, until, world } from './fixtures'

/** MECANIC.ANM, as far as the submachine gun goes. */
const MECANIC: Record<string, SequenceInfo> = {
  ...COMANDO,
  DESENFUNDAMETRALLETA: seq('DESENFUNDAMETRALLETA', 2, 0, 4, false),
  APUNTAMETRALLETA: seq('APUNTAMETRALLETA', 1, 0, 2, false),
  DISPARAMETRALLETA: seq('DISPARAMETRALLETA', 3, 0, 6, false),
  EMBARCADO: seq('EMBARCADO', 2, 65, 0),
}

/** The driver of MAPA0000: IT_METRALLETA, `auDisparar .ARMAS METRALLETA`, `rounds` rounds. */
const driverKit = (rounds: number): KitInput => ({
  items: [{ token: 'IT_METRALLETA', available: true }],
  actions: [
    { name: 'acMuerte', charisma: 999 },
    { name: 'auGoto', charisma: 200 },
    { name: 'auDisparar', charisma: 200 },
    { name: 'auUsar', charisma: 200 },
    { name: 'auUsarVehiculo', charisma: 200 },
  ],
  weapons: ['METRALLETA'],
  ammo: { METRALLETA: rounds },
})

const driver = (x: number, y = 150, rounds = 100, id = 'D'): UnitInit => ({
  id,
  anim: 'MECANIC',
  x,
  y,
  angle: 0,
  sequences: MECANIC,
  leavesFootprints: false,
  kit: driverKit(rounds),
  death: { charisma: 999 },
})

/** Touches the verb (no target: draw it, or put it away). */
const smg = (w: World, unit = 'D') => w.command({ type: 'verb', unit, verb: 'METRALLETA' })

/** A tap on the map with the submachine gun out. */
const tap = (w: World, target: VerbTarget, unit = 'D') =>
  w.command({ type: 'verb', unit, verb: 'METRALLETA', target })

const at = (w: World, id: string): VerbTarget => {
  const t = w.unit(id)!
  return { x: t.x, y: t.y, unit: t.id, object: null }
}
const point = (x: number, y = 150): VerbTarget => ({ x, y, unit: null, object: null })

/** Draws it (DESENFUNDAMETRALLETA, 4 ticks) and waits until it is out. */
function drawn(w: World, unit = 'D') {
  smg(w, unit)
  run(w, 5)
  w.takeSaid()
  w.takeSounds()
}

/** Taps `target` and steps until the burst starts; returns the ticks it took. */
function fire(w: World, target: VerbTarget, unit = 'D') {
  tap(w, target, unit)
  return until(w, () => w.unit(unit)!.verb?.state === GUN_STATE.burst, 20)
}

const state = (u: Unit) => u.verb?.state
const hurt = (u: Unit) => u.energy!.max - u.energy!.current

describe('the submachine gun: the action', () => {
  it('drawn in 4 ticks with NM; a tap at 350 fires (the pistol would not reach); at 450, IM and no burst', () => {
    const w = world([driver(100), soldier('S', 450), soldier('F', 550, 250)])
    const d = w.unit('D')!
    smg(w)
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(d.pose).toEqual({ name: 'DESENFUNDAMETRALLETA', speed: 1 })
    expect(d.kit!.running).toBe('METRALLETA')
    expect(state(d)).toBe(GUN_STATE.out)
    run(w, 4)
    expect(fire(w, at(w, 'S'))).toBeLessThan(10)
    expect(w.lastShot).toMatchObject({ shooter: 'D', target: 'S', outcome: 'burst' })
    until(w, () => state(d) === GUN_STATE.out, 40)
    w.takeSaid()
    tap(w, at(w, 'F'))
    until(w, () => w.lastShot?.target === 'F', 20)
    expect(w.lastShot).toMatchObject({ target: 'F', outcome: 'range' })
    expect(lines(w)).toEqual(['IM'])
    expect(state(d)).toBe(GUN_STATE.out)
  })

  it('the burst: 5 bullets on the 5 ticks after the shot, from −10° to +10°; the middle one with no jitter at the feet', () => {
    const w = world([driver(100), soldier('S', 450)])
    drawn(w)
    fire(w, at(w, 'S'))
    const d = w.unit('D')!
    const ends: number[][] = []
    for (let i = 0; i < 5; i++) {
      w.step()
      const dust = w.dusts[w.dusts.length - 1]!
      expect(dust.born).toBe(w.tick - 1)
      ends.push([...dust.at])
    }
    w.step()
    expect(w.dusts.filter((x) => x.born === w.tick - 1)).toEqual([])
    const angles = ends.map(([x, y]) => (Math.atan2(y! - d.y, x! - d.x) * 180) / Math.PI)
    for (const [i, a] of angles.entries()) expect(Math.abs(a - (i * 5 - 10))).toBeLessThan(1.5)
    expect(ends[2]).toEqual([450, 150, 0])
  })

  it('spends 4 rounds a burst, sounds MET0 while it lasts, then cools down 10 ticks and is out again in the next', () => {
    const w = world([driver(100), soldier('S', 450)])
    const d = w.unit('D')!
    drawn(w)
    fire(w, at(w, 'S'))
    expect(d.sound).toEqual(SMG_SOUND)
    run(w, 5)
    expect(d.kit!.ammo.METRALLETA).toBe(96)
    expect(verbCount(d.kit!, 'METRALLETA')).toBe(19)
    expect(state(d)).toBe(GUN_STATE.cooling)
    expect(d.sound).toBeNull()
    expect(until(w, () => state(d) === GUN_STATE.out, 20)).toBe(11)
  })

  it('a tap during the burst changes nothing', () => {
    const w = world([driver(100), soldier('S', 450), soldier('T', 400, 250)])
    const d = w.unit('D')!
    drawn(w)
    fire(w, at(w, 'S'))
    w.step()
    const before = JSON.stringify(d.verb)
    tap(w, at(w, 'T'))
    w.step()
    expect(d.verb!.unit).toBe(JSON.parse(before).unit)
    expect(state(d)).toBe(GUN_STATE.burst)
  })

  it('follows a target that walks: the burst moves with it', () => {
    const w = world([driver(100), soldier('S', 450, 120)])
    drawn(w)
    w.command({ type: 'moveTo', unit: 'S', x: 450, y: 280, run: false, direct: true })
    run(w, 10)
    fire(w, at(w, 'S'))
    const s = w.unit('S')!
    // The move it made in the tick before (the same for everyone: OURS).
    const moved = w['lastMoves'].get('S')!
    expect(moved[1]).toBeGreaterThan(0)
    expect(w.unit('D')!.verb!.weapon!.burst!.velocity).toEqual(moved)
    // Where it stood when the driver aimed: it moves after him in the tick.
    const [x0, y0] = [s.prevX, s.prevY]
    run(w, 3)
    const middle = w.dusts[w.dusts.length - 1]!
    // The vector moves on by that before each bullet and turns 5° after it (FUN_005d4100): the
    // 3rd falls at the feet plus the move, the move turned 5° and the move turned 10°.
    const turned = (deg: number) => {
      const r = (deg * Math.PI) / 180
      return [
        moved[0] * Math.cos(r) - moved[1] * Math.sin(r),
        moved[0] * Math.sin(r) + moved[1] * Math.cos(r),
      ]
    }
    const [a, b, c] = [turned(0), turned(5), turned(10)]
    expect(middle.at[0]).toBeCloseTo(x0 + a[0]! + b[0]! + c[0]!, 6)
    expect(middle.at[1]).toBeCloseTo(y0 + a[1]! + b[1]! + c[1]!, 6)
  })

  it('with 4 rounds the verb shows at 0; the 25th burst goes, leaves it unavailable and the action stops with IM', () => {
    const w = world([driver(100, 150, 4), soldier('S', 450)])
    const d = w.unit('D')!
    expect(verbCount(d.kit!, 'METRALLETA')).toBe(0)
    expect(verbVisible(d.kit!, 'METRALLETA')).toBe(true)
    drawn(w)
    fire(w, at(w, 'S'))
    run(w, 5)
    expect(d.kit!.ammo.METRALLETA).toBe(0)
    expect(verbVisible(d.kit!, 'METRALLETA')).toBe(false)
    until(w, () => d.verb === null || d.verb.phase === 'end', 20)
    expect(lines(w)).toContain('IM')
    expect(d.kit!.running).toBeNull()
  })
})

describe("the submachine gun: the engine's questions", () => {
  it('weaponBlocked by range (400), weaponReady out or aiming, firing while aiming, in the burst or its DISPARA…', () => {
    const w = world([driver(100), soldier('S', 450), soldier('F', 550, 250)])
    const d = w.unit('D')!
    expect(w.weaponBlocked('D', at(w, 'S'))).toBeNull()
    expect(w.weaponReady('D')).toBe(false)
    drawn(w)
    expect(w.weaponBlocked('D', at(w, 'S'))).toBeNull()
    expect(w.weaponBlocked('D', at(w, 'F'))).toBe('range')
    expect(w.weaponReady('D')).toBe(true)
    expect(w.firing('D')).toBe(false)
    // Facing it already, it fires in the tick of the tap.
    tap(w, at(w, 'S'))
    w.step()
    expect(state(d)).toBe(GUN_STATE.burst)
    expect(w.weaponReady('D')).toBe(false)
    expect(w.firing('D')).toBe(true)
    until(w, () => state(d) === GUN_STATE.cooling, 20)
    expect(w.weaponReady('D')).toBe(false)
    until(w, () => !w.firing('D'), 20)
    expect(state(d)).toBe(GUN_STATE.cooling)
    until(w, () => state(d) === GUN_STATE.out, 20)
    expect(w.weaponReady('D')).toBe(true)
  })
})

describe('the submachine gun: the dust', () => {
  it('hits on the tick after the bullet, where the target is then; a soldier falls to one bullet (100)', () => {
    const w = world([driver(100), soldier('S', 450)])
    const s = w.unit('S')!
    drawn(w)
    fire(w, at(w, 'S'))
    run(w, 3)
    expect(w.dusts[w.dusts.length - 1]!.at).toEqual([450, 150, 0])
    expect(s.death).toBeNull()
    w.step()
    expect(s.death).not.toBeNull()
  })

  it('hits only the first one that touches it', () => {
    const w = world([driver(100), soldier('S', 451, 140), soldier('T', 451, 160)])
    drawn(w)
    fire(w, point(451))
    run(w, 6)
    expect(w.dusts.some((d) => Math.hypot(d.at[0] - 451, d.at[1] - 150) < 1e-6)).toBe(true)
    const dead = ['S', 'T'].filter((id) => w.unit(id)!.death !== null)
    expect(dead).toHaveLength(1)
  })

  it('lasts 9 ticks: a soldier who walks into it on its 9th falls; on its 10th, not', () => {
    for (const [late, falls] of [
      [9, true],
      [10, false],
    ] as const) {
      const w = world([driver(100), soldier('S', 450, 260)])
      const s = w.unit('S')!
      drawn(w)
      fire(w, point(450))
      run(w, 3)
      const dust = w.dusts[w.dusts.length - 1]!
      expect(dust.at.slice(0, 2)).toEqual([450, 150])
      run(w, late - 1)
      s.x = 450
      s.y = 150
      s.prevX = 450
      s.prevY = 150
      w.step()
      expect(s.death !== null).toBe(falls)
    }
  })

  it('hits a comrade, who says SD (friendly fire)', () => {
    const w = world([driver(100), { ...marine(450, 150, 'B', MARINE), name: 'COMANDO' }])
    drawn(w)
    fire(w, at(w, 'B'))
    run(w, 4)
    expect(hurt(w.unit('B')!)).toBe(100)
    expect(w.takeSaid().map((x) => `${x.unit}:${x.line}`)).toContain('B:SD')
  })

  it('does not hit a body nor the camouflaged', () => {
    const w = world([driver(100), soldier('S', 450), marine(460, 160, 'B', MARINE)])
    const b = w.unit('B')!
    b.camouflaged = true
    drawn(w)
    fire(w, at(w, 'S'))
    run(w, 6)
    expect(w.unit('S')!.death).not.toBeNull()
    expect(b.death).toBeNull()
    expect(hurt(b)).toBe(0)
  })

  it('a barrel explodes', () => {
    const w = world([driver(100)], [barrel('BARRIL1', 400)])
    drawn(w)
    fire(w, { x: 400, y: 150, unit: null, object: 'BARRIL1' })
    until(w, () => w.object('BARRIL1')!.exploded, 10)
    expect(w.object('BARRIL1')!.exploded).toBe(true)
  })

  it("a soldier's bullet hits no soldier and no barrel (side 2: the allies)", () => {
    const w = world([driver(100), soldier('T', 450)], [barrel('BARRIL1', 600, 250)])
    const record = w.unit('T')!
    // Its dust where the soldier and the barrel stand.
    for (const [x, y] of [
      [450, 150],
      [600, 250],
    ] as const)
      w['makeDust']([x, y, 0], { power: 30, type: 0, side: 2, once: true, from: 'S' })
    run(w, 3)
    expect(hurt(record)).toBe(0)
    expect(w.object('BARRIL1')!.exploded).toBe(false)
  })
})

// The raft: ground up to x = 500, shallow water to 600, deep water beyond.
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

const rider = (id: string, x: number, skills: number): UnitInit => ({
  id,
  anim: 'MECANIC',
  x,
  y: 150,
  angle: 0,
  sequences: MECANIC,
  leavesFootprints: false,
  kit: {
    items: [{ token: 'IT_MANO', available: true }],
    actions: [
      { name: 'acMuerte', charisma: 999 },
      { name: 'auGoto', charisma: 200 },
      { name: 'auUsar', charisma: 200 },
      { name: 'auUsarVehiculo', charisma: 200 },
    ],
  },
  death: { charisma: 999 },
  rider: { skills, use: skills ? CRAFT_USE.water : 0 },
})

function raftWorld(raftX = 540, units: UnitInit[] = []) {
  const typeOf = (c: number) => (c < 5 ? 0 : c === 5 ? 1 : 3)
  const cells = Array.from({ length: 36 }, (_, i) => ({
    c: i % 12,
    r: Math.floor(i / 12),
    typeId: typeOf(i % 12),
  }))
  return new World(buildNavMesh(gridSec(cells, 12, 3)), [driver(250, 150), ...units], {
    objects: [
      {
        id: 'BALSA',
        kind: 'raft',
        macro: 'ZODIAC',
        anim: 'BARCA',
        sequences: { ANDAR: seq('ANDAR', 1, 0, 0), PINCHAR: seq('PINCHAR', 4, 0, 8, false) },
        radius: 30,
        height: 40,
        holder: null,
        x: raftX,
        y: 150,
        angle: 0,
        craft: ZODIAC,
      },
    ],
  })
}

const atRaft = (w: World): VerbTarget => {
  const o = w.object('BALSA')!
  return { x: o.x, y: o.y, unit: null, object: o.id }
}

describe('the submachine gun: the raft', () => {
  it('a bullet at the empty raft punctures it (PINCHAR, blocked); nobody gets in', () => {
    const w = raftWorld(540, [rider('M', 300, CRAFT_TYPE.raft)])
    const raft = w.object('BALSA')!
    drawn(w)
    fire(w, atRaft(w))
    until(w, () => raft.state === RAFT.punctured, 10)
    expect(raft.state).toBe(RAFT.punctured)
    expect(raft.sequence).toBe('PINCHAR')
    expect(raft.craft!.blocked).toBe(true)
    w.command({ type: 'use', unit: 'M', object: 'BALSA' })
    run(w, 200)
    expect(w.unit('M')!.aboard).toBeNull()
  })

  it('punctured on deep water, it sinks: sinkRow from 20 down to 1', () => {
    const w = raftWorld(640)
    const raft = w.object('BALSA')!
    drawn(w)
    fire(w, atRaft(w))
    until(w, () => raft.state === RAFT.punctured, 10)
    const rows: number[] = []
    for (let i = 0; i < 25; i++) {
      w.step()
      rows.push(raft.sinkRow)
    }
    expect(rows[0]).toBe(RAFT_SINK_ROW - 1)
    expect(rows.slice(0, 19)).toEqual(Array.from({ length: 19 }, (_, i) => RAFT_SINK_ROW - 1 - i))
    expect(rows.slice(19)).toEqual(Array(6).fill(1))
  })

  it('shares the impact among those on board, the pilot only if alone; when all are dead, it is punctured', () => {
    const w = raftWorld(540, [rider('LANCHERO', 300, CRAFT_TYPE.raft), rider('COMANDO', 320, 0)])
    const raft = w.object('BALSA')!
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    w.command({ type: 'use', unit: 'COMANDO', object: 'BALSA' })
    until(w, () => !!w.unit('LANCHERO')!.aboard && !!w.unit('COMANDO')!.aboard, 600)
    const [m, c] = [w.unit('LANCHERO')!, w.unit('COMANDO')!]
    w['impactRaft'](raft, { type: 0, power: 100, from: 'D' })
    expect([hurt(m), hurt(c)]).toEqual([0, 50])
  })

  it('with the pilot alone, he gets it all; when he dies, it is punctured', () => {
    const w = raftWorld(540, [rider('LANCHERO', 300, CRAFT_TYPE.raft)])
    const raft = w.object('BALSA')!
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(w, () => !!w.unit('LANCHERO')!.aboard, 600)
    const m = w.unit('LANCHERO')!
    w['impactRaft'](raft, { type: 0, power: 100, from: 'D' })
    expect(hurt(m)).toBe(100)
    expect(raft.state).not.toBe(RAFT.punctured)
    w['impactRaft'](raft, { type: 0, power: 300, from: 'D' })
    w.step()
    expect(m.death).not.toBeNull()
    expect(raft.state).toBe(RAFT.punctured)
  })

  it('takes the side of whoever gets in (CHIVABANDO) and keeps it when they leave', () => {
    const w = raftWorld(540, [{ ...rider('M', 300, CRAFT_TYPE.raft), side: 1 }])
    const raft = w.object('BALSA')!
    expect(raft.craft!.side).toBe(0)
    w.command({ type: 'use', unit: 'M', object: 'BALSA' })
    until(w, () => !!w.unit('M')!.aboard, 600)
    expect(raft.craft!.side).toBe(1)
  })
})
