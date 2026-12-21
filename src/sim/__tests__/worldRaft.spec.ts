import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { inReach, RAFT, type ObjectInit } from '../objects'
import { verbStack, type KitInput } from '../verbs'
import { World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** LANCHIST.ANM, as far as the raft goes: LANZABARCA lasts 9 ticks. */
const MARINE_SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  LANZABARCA: seq('LANZABARCA', 3, 0, 9, false),
}

/** BARCA.ANM: afloat, and INFLAR in 20 ticks. */
const RAFT_SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 1, 0, 0),
  INFLAR: seq('INFLAR', 5, 0, 20, false),
}

/** The marine of MAPA0000: BALSA starts hidden, as the raft is on the map. */
const MARINE: KitInput = {
  items: [
    { token: 'IT_PISTOLA', available: true },
    { token: 'IT_BALSA', available: false },
    { token: 'IT_MANO', available: true },
  ],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auManejaBalsa', charisma: 200 },
  ],
  item: { object: 'BALSA', verb: 'IT_BALSA', release: 'LANZABARCA' },
}

/** The marine carrying the raft (missions 1, 2…): BALSA starts available. */
const CARRYING: KitInput = {
  ...MARINE,
  items: MARINE.items.map((i) => ({ ...i, available: true })),
}

/**
 * Ten cells of 100 × 100 by three rows: ground up to x = 500, then shallow water (500–600), then
 * deep water. The marine at (x, 150) facing east; the raft on the map or in its container.
 */
function world(x: number, raft: Partial<ObjectInit>, kit: KitInput = MARINE) {
  const typeOf = (c: number) => (c < 5 ? 0 : c === 5 ? 1 : 3)
  const cells = Array.from({ length: 30 }, (_, i) => ({
    c: i % 10,
    r: Math.floor(i / 10),
    typeId: typeOf(i % 10),
  }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  const unit: UnitInit = {
    id: 'A',
    name: 'LANCHERO',
    anim: 'LANCHIST',
    x,
    y: 150,
    angle: 0,
    sequences: MARINE_SEQUENCES,
    leavesFootprints: false,
    kit,
  }
  return new World(mesh, [unit], {
    objects: [
      {
        id: 'BALSA',
        kind: 'raft',
        macro: 'ZODIAC',
        anim: 'BARCA',
        sequences: RAFT_SEQUENCES,
        radius: 30,
        height: 40,
        holder: null,
        ...raft,
      },
    ],
  })
}

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const lines = (w: World) => w.takeSaid().map((s) => s.line)
const stack = (u: Unit) => verbStack([u.kit!]).map((e) => e.id)
/** Steps until `done`, at most `max` ticks; returns how many it took. */
function until(w: World, done: () => boolean, max = 400) {
  let ticks = 0
  while (!done() && ticks < max) {
    w.step()
    ticks++
  }
  return ticks
}

describe('the raft', () => {
  it('reads ClassAUManejaItem from the kit: its object, its verb and its animation', () => {
    const w = world(150, { x: 560, y: 150 })
    const a = w.unit('A')!
    expect(a.items).toEqual({ object: 'BALSA', verb: 'BALSA', release: 'LANZABARCA' })
    expect(w.object('BALSA')).toMatchObject({ state: RAFT.afloat, shown: true, sequence: 'ANDAR' })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO'])
  })

  it('is picked up with the hand: it folds, the marine plays LANZABARCA backwards, BALSA shows', () => {
    const w = world(150, { x: 560, y: 150 })
    const a = w.unit('A')!
    const raft = w.object('BALSA')!
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'MANO',
      target: { x: 560, y: 150, unit: null, object: 'BALSA' },
    })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    // The hand walks until the bodies are within reach, then gives it to ClassAUManejaItem.
    until(w, () => a.verb?.verb === 'BALSA')
    expect(inReach(a, raft)).toBe(true)
    expect(a.verb).toMatchObject({ verb: 'BALSA', state: 4, object: 'BALSA' })
    // Asked, the raft folds first: INFLAR backwards, 20 ticks.
    w.step()
    expect(raft).toMatchObject({ state: RAFT.folding, sequence: 'INFLAR', playback: -1 })
    expect(a.verb?.state).toBe(4)
    // The commando asks before the raft's tick, so it hears yes the tick after the 20.
    const folding = until(w, () => a.verb?.state === 5)
    expect(folding).toBe(21)
    // Folded, it goes into the marine's container; he plays LANZABARCA backwards.
    expect(raft).toMatchObject({ holder: 'A', shown: false, state: RAFT.folded })
    expect(a.pose).toEqual({ name: 'LANZABARCA', speed: -1 })
    expect(a.kit!.carried).toEqual([{ token: 'BALSA', macro: 'ZODIAC' }])
    expect(stack(a)).not.toContain('BALSA')
    w.takeSaid()
    const back = until(w, () => a.verb?.phase === 'end')
    expect(back).toBe(9)
    expect(lines(w)).toEqual(['NM'])
    expect(a.pose).toBeNull()
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'BALSA'])
    // Carried, it goes with him.
    w.command({ type: 'moveTo', unit: 'A', x: 150, y: 150, run: false })
    run(w, 30)
    expect([raft.x, raft.y]).toEqual([a.x, a.y])
  })

  it('is deployed on the water in front: hidden while LANZABARCA plays, then inflating', () => {
    const w = world(540, { holder: 'A' }, CARRYING)
    const a = w.unit('A')!
    const raft = w.object('BALSA')!
    expect(raft).toMatchObject({ state: RAFT.folded, shown: false })
    w.command({ type: 'verb', unit: 'A', verb: 'BALSA' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    // The two bodies 1 apart: 10 + 30 + 1 ahead.
    expect(raft).toMatchObject({ holder: null, shown: false, x: 581, y: 150 })
    expect(a.kit!.carried).toEqual([])
    expect(a.pose).toEqual({ name: 'LANZABARCA', speed: 1 })
    // Out of the container, the raft inflates at once (INFLAR forwards).
    expect(raft).toMatchObject({ state: RAFT.inflating, sequence: 'INFLAR', playback: 1 })
    expect(stack(a)).toEqual(['BALSA'])
    // It is shown once LANZABARCA has played (9 ticks), counted after the turn (none here: the
    // first tick already went from 7 to 3).
    run(w, 8)
    expect(raft.shown).toBe(false)
    w.step()
    expect(raft.shown).toBe(true)
    expect(a.verb).toMatchObject({ verb: 'BALSA', phase: 'end', state: 1 })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO'])
    // INFLAR lasts 20 ticks from the one after it left the container; then it is afloat.
    run(w, 10)
    expect(raft.state).toBe(RAFT.inflating)
    w.step()
    expect(raft).toMatchObject({ state: RAFT.afloat, sequence: 'ANDAR' })
  })

  it('is thrown from the bank: water under its centre is enough, its body may overlap the shore', () => {
    const w = world(470, { holder: 'A' }, CARRYING)
    w.command({ type: 'verb', unit: 'A', verb: 'BALSA' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(w.object('BALSA')).toMatchObject({ holder: null, x: 511, y: 150 })
  })

  it('cannot be deployed on land: after 16 tries the marine says IM and keeps it', () => {
    const w = world(150, { holder: 'A' }, CARRYING)
    const a = w.unit('A')!
    // Straight ahead fails at the start; the 16 tries of state 6 run in the same tick.
    w.command({ type: 'verb', unit: 'A', verb: 'BALSA' })
    w.step()
    expect(lines(w)).toEqual(['IM'])
    expect(a.verb).toMatchObject({ phase: 'end', state: 1 })
    expect(w.object('BALSA')).toMatchObject({ holder: 'A' })
    expect(stack(a)).toContain('BALSA')
  })

  it('cannot be cancelled: neither touching its verb nor a tap on the map stop it', () => {
    const w = world(540, { holder: 'A' }, CARRYING)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'BALSA' })
    w.step()
    w.command({ type: 'verb', unit: 'A', verb: 'BALSA' })
    w.command({ type: 'moveTo', unit: 'A', x: 150, y: 150, run: false })
    w.step()
    expect(a.verb).toMatchObject({ verb: 'BALSA', phase: 'act', state: 3 })
    expect(a.path).toEqual([])
    run(w, 9)
    expect(w.object('BALSA')!.shown).toBe(true)
  })

  it('a commando without ClassAUManejaItem walks to it with the hand and leaves it afloat', () => {
    const w = world(
      150,
      { x: 560, y: 150 },
      {
        items: [{ token: 'IT_MANO', available: true }],
        actions: [{ name: 'auCoger', charisma: 200 }],
      },
    )
    const a = w.unit('A')!
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'MANO',
      target: { x: 560, y: 150, unit: null, object: 'BALSA' },
    })
    run(w, 200)
    expect(a.items).toBeNull()
    expect(a.verb).toMatchObject({ verb: 'MANO', phase: 'end' })
    expect(w.object('BALSA')).toMatchObject({ holder: null, state: RAFT.afloat })
  })
})
