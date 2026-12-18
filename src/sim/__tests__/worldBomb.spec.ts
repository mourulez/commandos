import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { BARREL_STATE, BOMB, EXPLOSION, type ObjectInit } from '../objects'
import { EXPLOSION_SOUND, TICKTOCK_SOUND } from '../sound'
import { verbCount, verbStack, type KitInput } from '../verbs'
import { World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** ARTIFIC.ANM, as far as the bomb goes: PONEBOMBA, once, 4 frames in 14 ticks. */
const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  PONEBOMBA: seq('PONEBOMBA', 4, 0, 14, false),
}

/** ARTEFACT.ANM and EXPLOS1.ANM: the bomb, and its explosion (14 frames in 20 ticks). */
const BOMB_SEQUENCES: Record<string, SequenceInfo> = {
  ARTEFACTO: { ...seq('ARTEFACTO', 1, 0, 0), directions: 1 },
  EXPLOSION1: { ...seq('EXPLOSION1', 14, 0, 20, false), directions: 1 },
}

/** The sapper of MAPA0001, as far as the bombs go: two time bombs of 200 ticks. */
const SAPPER: KitInput = {
  items: [
    { token: 'IT_PISTOLA', available: true },
    { token: 'IT_BOMBATIEMPO', available: true },
    { token: 'IT_MANO', available: true },
  ],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auManejaBomba', charisma: 200 },
  ],
  handles: ['BOMBA1', 'BOMBA2'],
  carried: [
    { token: 'BOMBA1', macro: 'BOMBARET' },
    { token: 'BOMBA2', macro: 'BOMBARET' },
  ],
}

const bomb = (id: string): ObjectInit => ({
  id,
  kind: 'bomb',
  macro: 'BOMBARET',
  actions: ['acBomba'],
  anim: 'ARTEFACT',
  sequences: BOMB_SEQUENCES,
  holder: 'A',
  delay: 200,
})

/**
 * Ten cells of 100 × 100 by three rows, all ground; the sapper at (x, 150) facing east, and maybe
 * others and more objects.
 */
function world(x = 150, others: UnitInit[] = [], objects: ObjectInit[] = [], death = false) {
  const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  const unit: UnitInit = {
    id: 'A',
    anim: 'ARTIFIC',
    x,
    y: 150,
    angle: 0,
    sequences: SEQUENCES,
    leavesFootprints: false,
    kit: SAPPER,
    death: death ? { charisma: 999 } : null,
  }
  return new World(mesh, [unit, ...others], {
    objects: [bomb('BOMBA1'), bomb('BOMBA2'), ...objects],
  })
}

/** A soldier with acMuerte standing at (x, y). */
const soldier = (id: string, x: number, y = 150): UnitInit => ({
  id,
  anim: 'ALEMAN2',
  x,
  y,
  angle: 0,
  sequences: SEQUENCES,
  leavesFootprints: false,
  death: { charisma: 999 },
})

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const lines = (w: World) => w.takeSaid().map((s) => s.line)
function until(w: World, done: () => boolean, max = 400) {
  for (let t = 0; t < max && !done(); t++) w.step()
}
const stack = (u: Unit) => verbStack([u.kit!]).map((e) => e.id)

/** Drops a bomb straight ahead and lets the action end: 15 ticks. */
function dropped(w = world()) {
  w.command({ type: 'verb', unit: 'A', verb: 'BOMBATIEMPO' })
  run(w, 15)
  w.takeSaid()
  w.takeSounds()
  return w
}

/** Touches the bomb with the hand and lets AuManejaBomba pick it up. */
function pickUp(w: World, id: string) {
  const o = w.object(id)!
  w.command({
    type: 'verb',
    unit: 'A',
    verb: 'MANO',
    target: { x: o.x, y: o.y, unit: null, object: o.id },
  })
}

describe('the time bomb', () => {
  it('starts in the sapper container: two of them, its verb counting two', () => {
    const w = world()
    const a = w.unit('A')!
    expect(a.bombs).toEqual({
      entries: [
        { token: 'BOMBA1', activable: false, carried: true },
        { token: 'BOMBA2', activable: false, carried: true },
      ],
      drops: 0,
    })
    expect(w.object('BOMBA1')).toMatchObject({ holder: 'A', shown: false, state: BOMB.still })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'BOMBATIEMPO'])
    expect(verbCount(a.kit!, 'BOMBATIEMPO')).toBe(2)
  })

  it('is put down ahead, hidden until PONEBOMBA has played, 14 ticks after facing it', () => {
    const w = world()
    const a = w.unit('A')!
    const b = w.object('BOMBA1')!
    w.command({ type: 'verb', unit: 'A', verb: 'BOMBATIEMPO' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    // Out of the container, at the radii plus 1, hidden; it already faces it: PONEBOMBA forwards.
    expect(b).toMatchObject({ holder: null, shown: false, x: 171, y: 150, dropped: 1 })
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', phase: 'act', state: 5, stub: false })
    expect(a.pose).toEqual({ name: 'PONEBOMBA', speed: 1 })
    // The stack is only its verb, still counting two.
    expect(verbStack([a.kit!])).toEqual([{ id: 'BOMBATIEMPO', count: 2, use: 'immediate' }])
    run(w, 13)
    expect(b.shown).toBe(false)
    expect(a.sequence).toBe('PONEBOMBA')
    w.step()
    expect(b).toMatchObject({ shown: true, state: BOMB.counting, ticks: 1, sound: TICKTOCK_SOUND })
    expect(a.verb).toMatchObject({ phase: 'end', result: 'done' })
    expect(a.pose).toBeNull()
    expect(a.kit!.running).toBeNull()
    expect(a.arbiter?.owner).toBeNull()
    expect(verbStack([a.kit!])).toContainEqual({ id: 'BOMBATIEMPO', count: 1, use: 'immediate' })
    expect(a.bombs?.entries[0]?.carried).toBe(false)
  })

  it('explodes 200 ticks after it starts counting, and is gone once the explosion is over', () => {
    const w = dropped()
    const b = w.object('BOMBA1')!
    // It started counting in the tick it showed, and counted that tick.
    run(w, 198)
    expect(b).toMatchObject({ exploded: false, ticks: 199, sound: TICKTOCK_SOUND })
    expect(w.takeSounds()).toEqual([])
    expect(w.shake).toBeNull()
    w.step()
    expect(b).toMatchObject({ exploded: true, removed: false, sound: null })
    // It shakes the screen (FUN_0062e540(10, 1.0)): counted in the same tick, 10 ticks on.
    expect(w.shake).toEqual({ on: true, ticks: 10, amplitude: 1, counter: 1 })
    expect(b.anim).toBe(EXPLOSION.anim)
    expect(b.sequence).toBe(EXPLOSION.sequence)
    expect(w.takeSounds()).toEqual([{ ...EXPLOSION_SOUND, at: [171, 150] }])
    expect(w.craters).toEqual([{ id: 'BOMBA1:crater', x: 171, y: 150, z: 0, sequence: 'GRANDE' }])
    run(w, 9)
    expect(w.shake?.on).toBe(true)
    w.step()
    expect(w.shake?.on).toBe(false)
    run(w, 9)
    expect(b.removed).toBe(false)
    expect(b.frame).toBe(13)
    w.step()
    expect(b.removed).toBe(true)
  })

  it('cannot be picked up once it has exploded', () => {
    const w = dropped()
    run(w, 199)
    pickUp(w, 'BOMBA1')
    run(w, 5)
    const a = w.unit('A')!
    expect(a.verb).toMatchObject({ verb: 'MANO', phase: 'end' })
    expect(verbCount(a.kit!, 'BOMBATIEMPO')).toBe(1)
  })

  it('is picked up with the hand while it counts: it stops, and counts from 0 when dropped again', () => {
    const w = dropped()
    const a = w.unit('A')!
    const b = w.object('BOMBA1')!
    run(w, 50)
    pickUp(w, 'BOMBA1')
    // Within reach: the hand turns to it, and on its next tick hands it to AuManejaBomba.
    run(w, 2)
    expect(lines(w)).toEqual(['NM', 'NM'])
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', state: 2 })
    expect(a.pose).toEqual({ name: 'PONEBOMBA', speed: -1 })
    w.step()
    expect(b).toMatchObject({ holder: 'A', shown: false, state: BOMB.still, ticks: 0, sound: null })
    expect(a.bombs?.entries[0]).toMatchObject({ carried: true })
    expect(b.dropped).toBe(0)
    run(w, 14)
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', phase: 'end' })
    expect(verbCount(a.kit!, 'BOMBATIEMPO')).toBe(2)
    expect(stack(a)).toContain('BOMBATIEMPO')
    // It stays still in the container.
    run(w, 300)
    expect(b.exploded).toBe(false)
    // Dropped again, the first entry carried goes and counts from 0.
    dropped(w)
    expect(b).toMatchObject({ shown: true, state: BOMB.counting, ticks: 1, dropped: 2 })
  })

  it('drops the second with the first on the ground, and the verb goes with the last', () => {
    const w = dropped()
    const a = w.unit('A')!
    dropped(w)
    const second = w.object('BOMBA2')!
    // FUN_00559ed0 with 0 does not look at the other objects: straight ahead again.
    expect(second).toMatchObject({ shown: true, x: 171, y: 150, dropped: 2 })
    expect(verbCount(a.kit!, 'BOMBATIEMPO')).toBe(0)
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO'])
    expect(a.bombs?.entries.every((e) => !e.carried)).toBe(true)
  })

  it('cannot be cancelled: the verb again or a tap on the map do not stop PONEBOMBA', () => {
    const w = world()
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'BOMBATIEMPO' })
    run(w, 3)
    w.command({ type: 'verb', unit: 'A', verb: 'BOMBATIEMPO' })
    w.command({ type: 'moveTo', unit: 'A', x: 650, y: 150, run: false })
    w.step()
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', state: 5, phase: 'act' })
    expect(a.path).toEqual([])
    run(w, 11)
    expect(w.object('BOMBA1')!.shown).toBe(true)
    expect(w.object('BOMBA2')!.holder).toBe('A')
  })

  it('cannot be cancelled when the hand started it either', () => {
    const w = dropped()
    const a = w.unit('A')!
    pickUp(w, 'BOMBA1')
    run(w, 3)
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', state: 3 })
    w.command({ type: 'moveTo', unit: 'A', x: 650, y: 150, run: false })
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    expect(a.path).toEqual([])
    expect(a.crouched).toBe(false)
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', state: 3, phase: 'act' })
  })

  it('puts nothing down and says nothing with every direction against a wall', () => {
    // One cell of 40: the bomb, 21 from the sapper with a radius of 10, touches a wall everywhere.
    const mesh = buildNavMesh(gridSec([{ c: 0, r: 0 }], 1, 1, 40))
    const w = new World(
      mesh,
      [{ id: 'A', anim: 'ARTIFIC', x: 20, y: 20, angle: 0, sequences: SEQUENCES, kit: SAPPER }],
      { objects: [bomb('BOMBA1'), bomb('BOMBA2')] },
    )
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'BOMBATIEMPO' })
    w.step()
    expect(lines(w)).toEqual([])
    expect(a.verb).toMatchObject({ verb: 'BOMBATIEMPO', phase: 'end' })
    expect(w.object('BOMBA1')!.holder).toBe('A')
    expect(verbCount(a.kit!, 'BOMBATIEMPO')).toBe(2)
  })

  it('leaves no hole on water', () => {
    const cells = Array.from({ length: 30 }, (_, i) => ({
      c: i % 10,
      r: Math.floor(i / 10),
      typeId: i % 10 === 1 ? 1 : 0,
    }))
    const mesh = buildNavMesh(gridSec(cells, 10, 3))
    const w = new World(
      mesh,
      [{ id: 'A', anim: 'ARTIFIC', x: 150, y: 150, angle: 0, sequences: SEQUENCES, kit: SAPPER }],
      { objects: [bomb('BOMBA1'), bomb('BOMBA2')] },
    )
    dropped(w)
    run(w, 199)
    expect(w.craters.map((c) => c.sequence)).toEqual(['NADA'])
  })
})

describe('the explosion', () => {
  it('kills whoever is closer than 200 and their own radius (10) to the bomb, commandos too, and not at 210; they say nothing', () => {
    // The bomb goes down at (171, 150).
    const w = world(
      150,
      [soldier('S1', 380), soldier('S2', 381), soldier('S3', 171, 250)],
      [],
      true,
    )
    dropped(w)
    run(w, 199)
    expect(w.object('BOMBA1')!.exploded).toBe(true)
    expect(w.unit('A')!.death?.phase).toBe('dying')
    expect(w.unit('S1')!.death?.phase).toBe('dying')
    expect(w.unit('S3')!.death?.phase).toBe('dying')
    expect(w.unit('S2')!.death).toBeNull()
    expect(lines(w)).toEqual([])
    // The sapper falls, and takes no more orders: its other bomb stays with it.
    w.step()
    expect(w.unit('A')!.death?.phase).toBe('falling')
    w.command({ type: 'verb', unit: 'A', verb: 'BOMBATIEMPO' })
    run(w, 20)
    expect(w.object('BOMBA2')!.holder).toBe('A')
  })

  it('another bomb within its reach explodes on the next tick', () => {
    const w = dropped(world(150))
    dropped(w)
    const first = w.object('BOMBA1')!
    const second = w.object('BOMBA2')!
    until(w, () => first.exploded)
    expect(second).toMatchObject({ exploded: false, state: BOMB.counting })
    w.step()
    expect(second.exploded).toBe(true)
  })

  it('a barrel within its reach explodes on the next tick, with its own blast and hole', () => {
    const barrel: ObjectInit = {
      id: 'BARRIL1',
      kind: 'barrel',
      macro: 'BARRIL',
      actions: ['acBarrilExpl'],
      anim: 'BARRIL',
      radius: 10,
      height: 20,
      holder: null,
      x: 250,
      y: 250,
    }
    const w = dropped(world(150, [], [barrel]))
    const b = w.object('BARRIL1')!
    run(w, 199)
    expect(w.object('BOMBA1')!.exploded).toBe(true)
    // Hit (MSGA_IMPACTO of type 1): it explodes on its own tick, the next one.
    expect(b).toMatchObject({ exploded: false, state: BARREL_STATE.hit })
    w.takeSounds()
    w.step()
    expect(b).toMatchObject({ exploded: true, anim: EXPLOSION.anim, sequence: EXPLOSION.sequence })
    expect(w.takeSounds()).toEqual([{ ...EXPLOSION_SOUND, at: [250, 250] }])
    expect(w.craters).toContainEqual({
      id: 'BARRIL1:crater',
      x: 250,
      y: 250,
      z: 0,
      sequence: 'GRANDE',
    })
    // Once: hit again, it does nothing.
    w.step()
    expect(w.takeSounds()).toEqual([])
  })
})
