import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { inReach } from '../objects'
import { DECOY_SOUND } from '../sound'
import { verbCount, verbStack, type KitInput } from '../verbs'
import { World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
}

/** The green beret of MAPA0000, as far as the decoy goes. */
const BERET: KitInput = {
  items: [
    { token: 'IT_PISTOLA', available: true },
    { token: 'IT_MANO', available: true },
    { token: 'IT_SEGNUELO', available: true },
    { token: 'IT_ACTSENUELOOFF', available: false },
    { token: 'IT_ACTSENUELOON', available: false },
  ],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auManejaSegnuelo', charisma: 200 },
  ],
  handles: ['SEGNUELOUNO'],
  carried: [{ token: 'SEGNUELOUNO', macro: 'SEGNUELO' }],
}

/** The marine: a hand, and no AuManejaSegnuelo. */
const MARINE: KitInput = {
  items: [{ token: 'IT_MANO', available: true }],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
  ],
}

/** Ten cells of 100 × 100 by three rows, all ground; the beret at (x, 150) facing east. */
function world(x = 150) {
  const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  const unit = (id: string, ux: number, kit: KitInput): UnitInit => ({
    id,
    anim: 'COMANDO',
    x: ux,
    y: 150,
    angle: 0,
    sequences: SEQUENCES,
    leavesFootprints: false,
    kit,
  })
  return new World(mesh, [unit('A', x, BERET), unit('B', 650, MARINE)], {
    objects: [
      { id: 'SEGNUELOUNO', kind: 'decoy', macro: 'SEGNUELO', anim: 'SEGNUELO', holder: 'A' },
    ],
  })
}

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const lines = (w: World) => w.takeSaid().map((s) => s.line)
const stack = (u: Unit) => verbStack([u.kit!]).map((e) => e.id)

/** Drops the decoy where the beret stands and lets the action end. */
function dropped(x = 150) {
  const w = world(x)
  w.command({ type: 'verb', unit: 'A', verb: 'SEGNUELO' })
  run(w, 2)
  w.takeSaid()
  return w
}

describe('the decoy', () => {
  it('starts in the beret container: carried, not drawn, its verb counting one', () => {
    const w = world()
    const a = w.unit('A')!
    const decoy = w.object('SEGNUELOUNO')!
    expect(decoy).toMatchObject({ holder: 'A', shown: false, on: false, x: 150, y: 150 })
    expect(a.decoys).toEqual({ tokens: ['SEGNUELOUNO'], lit: false, drops: 0, beat: 0 })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'SEGNUELO'])
    expect(verbCount(a.kit!, 'SEGNUELO')).toBe(1)
  })

  it('is dropped straight ahead, the two bodies 1 apart, and shows on the next tick', () => {
    const w = world()
    const a = w.unit('A')!
    const decoy = w.object('SEGNUELOUNO')!
    w.command({ type: 'verb', unit: 'A', verb: 'SEGNUELO' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    // Out of the container, at the radii plus 1, but hidden until the commando faces it.
    expect(decoy).toMatchObject({ holder: null, shown: false, x: 171, y: 150, dropped: 1 })
    expect(a.verb).toMatchObject({ verb: 'SEGNUELO', phase: 'act', state: 5 })
    // While AuManejaSegnuelo runs, the stack is only its verb.
    expect(stack(a)).toEqual(['SEGNUELO'])
    w.step()
    expect(decoy.shown).toBe(true)
    expect(a.verb).toMatchObject({ phase: 'end', result: 'done', stub: false })
    expect(a.kit!.running).toBeNull()
    expect(a.kit!.carried).toEqual([])
    // Its slot shows the switch, off.
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'ACTSENUELOOFF'])
    expect(a.arbiter?.owner).toBeNull()
  })

  it('goes to the first free direction, every 22.5° clockwise, once the commando faces it', () => {
    // Against the east edge: ahead, at 22.5° and at 45° the decoy would touch the wall.
    const w = world(980)
    const a = w.unit('A')!
    const decoy = w.object('SEGNUELOUNO')!
    w.command({ type: 'verb', unit: 'A', verb: 'SEGNUELO' })
    w.step()
    const angle = (67.5 * Math.PI) / 180
    expect(decoy.x).toBeCloseTo(980 + 21 * Math.cos(angle))
    expect(decoy.y).toBeCloseTo(150 + 21 * Math.sin(angle))
    // 45° a tick: it faces 45°, still more than 5° off.
    expect(a.angle).toBe(45)
    expect(a.verb?.state).toBe(4)
    w.step()
    expect(a.angle).toBe(67.5)
    expect(decoy.shown).toBe(false)
    w.step()
    expect(decoy.shown).toBe(true)
  })

  it('stops a walk to drop it', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'A', x: 850, y: 150, run: false })
    run(w, 5)
    w.command({ type: 'verb', unit: 'A', verb: 'SEGNUELO' })
    run(w, 2)
    const a = w.unit('A')!
    expect(a.path).toEqual([])
    expect(w.object('SEGNUELOUNO')!.shown).toBe(true)
    run(w, 5)
    expect(a.path).toEqual([])
  })

  it('switches on and off: its sound, the slot showing its state, NM each time', () => {
    const w = dropped()
    const a = w.unit('A')!
    const decoy = w.object('SEGNUELOUNO')!
    w.command({ type: 'verb', unit: 'A', verb: 'ACTSENUELOOFF' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(decoy).toMatchObject({ on: true, sound: DECOY_SOUND })
    expect(a.decoys?.lit).toBe(true)
    expect(a.verb).toMatchObject({ verb: 'ACTSENUELOOFF', phase: 'end', result: 'done' })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'ACTSENUELOON'])
    w.command({ type: 'verb', unit: 'A', verb: 'ACTSENUELOON' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(decoy).toMatchObject({ on: false, sound: null })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'ACTSENUELOOFF'])
  })

  it('a switch does not stop a walk', () => {
    const w = dropped()
    w.command({ type: 'moveTo', unit: 'A', x: 850, y: 150, run: false })
    run(w, 3)
    w.command({ type: 'verb', unit: 'A', verb: 'ACTSENUELOOFF' })
    run(w, 3)
    const a = w.unit('A')!
    expect(a.path.length).toBeGreaterThan(0)
    expect(w.object('SEGNUELOUNO')!.on).toBe(true)
  })

  it('is picked up with the hand: walk, turn, then back in the container', () => {
    const w = dropped()
    const a = w.unit('A')!
    const decoy = w.object('SEGNUELOUNO')!
    w.command({ type: 'verb', unit: 'A', verb: 'ACTSENUELOOFF' })
    w.command({ type: 'moveTo', unit: 'A', x: 450, y: 150, run: false })
    run(w, 200)
    w.takeSaid()
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'MANO',
      target: { x: decoy.x, y: decoy.y, unit: null, object: decoy.id },
    })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.verb).toMatchObject({ verb: 'MANO', stub: false, state: 2 })
    // Walking until the bodies are within the hand's reach.
    let ticks = 1
    while (a.verb?.verb === 'MANO' && ticks < 300) {
      w.step()
      ticks++
    }
    expect(inReach(a, decoy)).toBe(true)
    // The hand says NM as it gets there (FUN_00424ea0) and gives it to AuManejaSegnuelo, which
    // turns to it, says NM too and takes it. Only one voice sounds at a time.
    expect(lines(w)).toEqual(['NM', 'NM'])
    expect(a.verb).toMatchObject({ verb: 'SEGNUELO', state: 2 })
    expect(a.kit!.running).toBeNull()
    w.step()
    expect(decoy).toMatchObject({ holder: 'A', shown: false, dropped: 0, sound: null })
    w.step()
    expect(a.verb).toMatchObject({ verb: 'SEGNUELO', phase: 'end', result: 'done' })
    // It was on: the ON switch hides, and the decoy can be dropped again.
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'SEGNUELO'])
    expect(verbCount(a.kit!, 'SEGNUELO')).toBe(1)
    expect(decoy.x).toBe(a.x)
    w.command({ type: 'verb', unit: 'A', verb: 'SEGNUELO' })
    run(w, 3)
    expect(decoy).toMatchObject({ holder: null, shown: true, on: false, dropped: 2 })
    expect(stack(a)).toContain('ACTSENUELOOFF')
  })

  it('a commando without AuManejaSegnuelo walks to it and leaves it there', () => {
    const w = dropped()
    const decoy = w.object('SEGNUELOUNO')!
    const b = w.unit('B')!
    w.command({
      type: 'verb',
      unit: 'B',
      verb: 'MANO',
      target: { x: decoy.x, y: decoy.y, unit: null, object: decoy.id },
    })
    run(w, 300)
    expect(inReach(b, decoy)).toBe(true)
    expect(b.verb).toMatchObject({ verb: 'MANO', phase: 'end' })
    expect(decoy).toMatchObject({ holder: null, shown: true })
  })

  it('a tap on the map while the hand walks cancels it and walks there', () => {
    const w = dropped()
    const decoy = w.object('SEGNUELOUNO')!
    const b = w.unit('B')!
    w.command({
      type: 'verb',
      unit: 'B',
      verb: 'MANO',
      target: { x: decoy.x, y: decoy.y, unit: null, object: decoy.id },
    })
    run(w, 3)
    w.command({ type: 'moveTo', unit: 'B', x: 850, y: 150, run: false })
    w.step()
    expect(b.verb).toMatchObject({ verb: 'MANO', phase: 'end' })
    expect(b.destination).toEqual([850, 150])
    run(w, 3)
    expect(b.kit!.running).toBeNull()
  })

  it('the hand on anything else is still a stub', () => {
    const w = world()
    w.command({ type: 'verb', unit: 'A', verb: 'MANO', target: { x: 400, y: 150, unit: null } })
    w.step()
    expect(w.unit('A')!.verb).toMatchObject({ verb: 'MANO', phase: 'end', stub: true })
  })
})
