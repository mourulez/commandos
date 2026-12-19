import { describe, expect, it } from 'vitest'

import { frameAt, type SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { commandoMasks, inReach, masksOf, type ObjectInit } from '../objects'
import { BARREL_LIFT_SOUND, BARREL_PUT_SOUND } from '../sound'
import type { KitInput } from '../verbs'
import { BARREL, World, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** COMANDO.ANM, as far as the barrel goes: COGEBARRIL once in 3 ticks, LLEVABARRIL by distance. */
const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  COGEBARRIL: seq('COGEBARRIL', 1, 0, 3, false),
  LLEVABARRIL: seq('LLEVABARRIL', 8, 33, 0),
}

/** The green beret of MAPA0000, as far as the barrel goes. */
const BERET: KitInput = {
  items: [
    { token: 'IT_PISTOLA', available: true },
    { token: 'IT_MANO', available: true },
  ],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auUsar', charisma: 200 },
    { name: 'auCogeBarril', charisma: 200 },
  ],
}

/** The marine: a hand and auUsar, and no AuCogeBarril. */
const MARINE: KitInput = {
  items: [{ token: 'IT_MANO', available: true }],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auUsar', charisma: 200 },
  ],
}

const barrel = (id: string, x: number, y = 150): ObjectInit => ({
  id,
  kind: 'barrel',
  macro: 'BARRIL',
  actions: ['acBarrilExpl'],
  anim: 'BARRIL',
  radius: 10,
  height: 20,
  holder: null,
  x,
  y,
})

const unit = (id: string, x: number, kit: KitInput, y = 150): UnitInit => ({
  id,
  anim: 'COMANDO',
  x,
  y,
  angle: 0,
  sequences: SEQUENCES,
  leavesFootprints: false,
  kit,
})

/** Ten cells of 100 × 100 by three rows, all ground: the beret at (150, 150), the marine at 650. */
function world(objects: ObjectInit[] = [barrel('BARRIL1', 300)]) {
  const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  return new World(mesh, [unit('A', 150, BERET), unit('B', 650, MARINE)], { objects })
}

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const lines = (w: World) => w.takeSaid().map((s) => s.line)
function until(w: World, done: () => boolean, max = 400) {
  let ticks = 0
  while (!done() && ticks < max) {
    w.step()
    ticks++
  }
  return ticks
}

const hand = (w: World, unitId: string, objectId: string) => {
  const o = w.object(objectId)!
  w.command({
    type: 'verb',
    unit: unitId,
    verb: 'MANO',
    target: { x: o.x, y: o.y, unit: null, object: o.id },
  })
}

/** The beret has picked BARRIL1 up with the hand and carries it. */
function carrying() {
  const w = world()
  const a = w.unit('A')!
  hand(w, 'A', 'BARRIL1')
  until(w, () => a.barrel!.state === BARREL.carrying)
  // It took it as it came within reach: its simulator still carries it on a few ticks.
  run(w, 10)
  w.takeSaid()
  w.takeSounds()
  return w
}

describe('the masks of the actions (0x7af978)', () => {
  it('the barrel is taken and used with 0x80, which only AuCogeBarril gives a commando', () => {
    expect(masksOf(['acBarrilExpl'])).toEqual({ pick: 0x80, use: 0x80 })
    expect(commandoMasks(['auGoto', 'auCoger', 'auCogeBarril', 'auManejaSegnuelo'])).toEqual({
      pick: 0x84,
      use: 0x80,
    })
    expect(commandoMasks(['auCoger', 'auUsar', 'auManejaBalsa'])).toEqual({ pick: 0x2, use: 0x1 })
    expect(commandoMasks(['auGarfio', 'acSerEspia'])).toEqual({ pick: 0, use: 0x60 })
  })

  it('a plain tap uses the barrel only for a commando with AuCogeBarril', () => {
    const w = world()
    expect(w.canUse('A', 'BARRIL1')).toBe(true)
    expect(w.canUse('B', 'BARRIL1')).toBe(false)
  })
})

describe('the barrel', () => {
  it('is lifted with the hand: NM, COGEBARRIL for 3 ticks, then in the container with RABC', () => {
    const w = world()
    const a = w.unit('A')!
    const o = w.object('BARRIL1')!
    hand(w, 'A', 'BARRIL1')
    w.step()
    expect(lines(w)).toEqual(['MV'])
    until(w, () => a.barrel!.state === BARREL.lift)
    expect(inReach(a, o)).toBe(true)
    // The hand says NM there (FUN_00424ea0); the barrel answers and AuCogeBarril starts.
    expect(lines(w)).toEqual(['NM'])
    expect(a.verb).toMatchObject({ verb: 'MANO', phase: 'end' })
    expect(a.kit!.running).toBeNull()
    w.step()
    expect(a.barrel!.state).toBe(BARREL.lifting)
    expect(a.pose).toEqual({ name: 'COGEBARRIL', speed: 1 })
    run(w, 2)
    expect(a.barrel!.state).toBe(BARREL.lifting)
    expect(o.holder).toBeNull()
    w.step()
    expect(a.barrel!.state).toBe(BARREL.carrying)
    expect(a.pose).toEqual({ name: 'LLEVABARRIL', speed: 1 })
    expect(o).toMatchObject({ holder: 'A', shown: false })
    expect(w.takeSounds()).toEqual([BARREL_LIFT_SOUND])
  })

  it('is carried walking, never running; LLEVABARRIL goes with the distance', () => {
    const w = carrying()
    const a = w.unit('A')!
    const o = w.object('BARRIL1')!
    w.command({ type: 'moveTo', unit: 'A', x: 700, y: 150, run: true })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.running).toBe(false)
    run(w, 10)
    expect(a.sequence).toBe('LLEVABARRIL')
    expect(a.frame).toBe(frameAt(a.distancePos, 33, 8, true))
    expect(a.distancePos).toBeGreaterThan(20)
    expect([o.x, o.y]).toEqual([a.x, a.y])
    until(w, () => a.path.length === 0)
    const frame = a.frame
    run(w, 5)
    expect(a.frame).toBe(frame)
    expect(a.barrel!.state).toBe(BARREL.carrying)
  })

  it('is put down by any verb: in front, shown, the commando turned to it, NM and RABS', () => {
    const w = carrying()
    const a = w.unit('A')!
    const o = w.object('BARRIL1')!
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(w.takeSounds()).toEqual([BARREL_PUT_SOUND])
    expect(a.barrel).toEqual({ state: BARREL.idle, ticks: 0, object: null })
    expect(o).toMatchObject({ holder: null, shown: true })
    const angle = (a.angle * Math.PI) / 180
    expect(o.x).toBeCloseTo(a.x + 21 * Math.cos(angle))
    expect(o.y).toBeCloseTo(a.y + 21 * Math.sin(angle))
    expect(a.crouched).toBe(true)
    expect(a.pose).toBeNull()
  })

  it('with nowhere to put it, the commando says IM, keeps it and the verb does not start', () => {
    const mesh = buildNavMesh(gridSec([{ c: 0, r: 0 }], 1, 1, 40))
    const w = new World(mesh, [unit('A', 20, BERET, 20)], {
      objects: [{ ...barrel('BARRIL1', 0), holder: 'A' }],
    })
    const a = w.unit('A')!
    a.barrel!.state = BARREL.carrying
    a.barrel!.object = 'BARRIL1'
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    expect(lines(w)).toEqual(['IM'])
    expect(w.takeSounds()).toEqual([])
    expect(a.barrel!.state).toBe(BARREL.carrying)
    expect(w.object('BARRIL1')!.holder).toBe('A')
    expect(a.crouched).toBe(false)
  })

  it('a commando without AuCogeBarril says NM with the hand and leaves it there', () => {
    const w = world([barrel('BARRIL1', 500)])
    const b = w.unit('B')!
    hand(w, 'B', 'BARRIL1')
    run(w, 200)
    expect(inReach(b, w.object('BARRIL1')!)).toBe(true)
    expect(lines(w)).toEqual(['MV', 'NM'])
    expect(b.barrel).toBeNull()
    expect(w.object('BARRIL1')!.holder).toBeNull()
  })

  it('a plain tap on it (auUsar) takes the green beret there, and he lifts it', () => {
    const w = world()
    const a = w.unit('A')!
    w.command({ type: 'use', unit: 'A', object: 'BARRIL1' })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.use).toMatchObject({ state: 2, object: 'BARRIL1' })
    until(w, () => a.barrel!.state === BARREL.carrying)
    expect(a.use).toBeNull()
    expect(w.object('BARRIL1')!.holder).toBe('A')
    // auUsar does not say NM: only the hand does.
    expect(lines(w)).toEqual([])
  })

  it('a plain tap does nothing for a commando that cannot use it', () => {
    const w = world([barrel('BARRIL1', 500)])
    const b = w.unit('B')!
    w.command({ type: 'use', unit: 'B', object: 'BARRIL1' })
    run(w, 5)
    expect(b.use).toBeNull()
    expect(b.path).toEqual([])
  })

  it('another barrel tapped while carrying one: this one goes down, and he goes for the other', () => {
    const w = world([barrel('BARRIL1', 300), barrel('BARRIL2', 500)])
    const a = w.unit('A')!
    hand(w, 'A', 'BARRIL1')
    until(w, () => a.barrel!.state === BARREL.carrying)
    w.takeSaid()
    w.takeSounds()
    expect(w.canUse('A', 'BARRIL2')).toBe(true)
    w.command({ type: 'use', unit: 'A', object: 'BARRIL2' })
    w.step()
    expect(lines(w)).toEqual(['NM', 'MV'])
    expect(w.takeSounds()).toEqual([BARREL_PUT_SOUND])
    expect(w.object('BARRIL1')).toMatchObject({ holder: null, shown: true })
    until(w, () => a.barrel!.state === BARREL.carrying)
    expect(a.barrel!.object).toBe('BARRIL2')
    expect(w.object('BARRIL2')!.holder).toBe('A')
  })
})
