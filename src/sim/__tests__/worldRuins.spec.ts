// Explosions in the world: a barrel shot blows up, kills whoever its blast reaches and sets fire
// to the tree next to it, whose own blast blows up the next barrel; a house is hit through its
// other part (AcTransmiteImpacto); each one's tiles are swapped for its ruins once.

import { describe, expect, it } from 'vitest'

import {
  FIRE_LOOP,
  HOUSE_BLAST_TYPE,
  HOUSE_IMPACTS,
  RUIN,
  STATIC_BLAST_TYPE,
  STATIC_IMPACTS,
  SWAP_DELAY,
  hitDestructible,
  impactCounts,
  type DestructibleInit,
} from '../destructible'
import { IMPACT } from '../explosion'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import {
  BARREL_STATE,
  EXPLOSION_SORT,
  explosionSort,
  impactBarrel,
  type ObjectInit,
} from '../objects'
import { EXPLOSION_SOUND } from '../sound'
import { World, type UnitInit } from '../world'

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

const soldier = (id: string, x: number, y = 150): UnitInit => ({
  id,
  anim: 'ALEMAN2',
  x,
  y,
  angle: 0,
  sequences: {},
  leavesFootprints: false,
  death: { charisma: 999 },
})

const tree: DestructibleInit = {
  id: 'ARBOL01',
  kind: 'static',
  x: 330,
  y: 150,
  z: 0,
  volume: { kind: 'cylinder', radius: 10, height: 60 },
  counts: impactCounts(STATIC_IMPACTS),
  burnTime: 50,
  swaps: [
    { poly: 'ARBOL01', pairs: [['ARBOL.RLE', 'NADA']] },
    { poly: 'ARBOL01S', pairs: [['SOMBRA.RLE', 'NADA']] },
  ],
  flamePoly: 'ARBOL01EXP1',
  flameCount: 2,
  blast: { type: STATIC_BLAST_TYPE, radius: 100, power: 0 },
  burst: null,
  loop: null,
  soundAt: [330, 150],
}

/** A house in two parts: A at x 700–800, B at x 800–900, which passes its impacts on to A. */
const part = (id: string, x0: number, forwardTo?: string): DestructibleInit => ({
  id,
  kind: 'house',
  x: x0 + 50,
  y: 250,
  z: 0,
  volume: {
    kind: 'prism',
    height: 80,
    points: [
      [x0, 210],
      [x0 + 100, 210],
      [x0 + 100, 290],
      [x0, 290],
    ],
  },
  counts: impactCounts(HOUSE_IMPACTS),
  burnTime: 50,
  swaps: [{ poly: id, pairs: [] }],
  flamePoly: 'CASA01EXP1',
  flameCount: 0,
  blast: { type: HOUSE_BLAST_TYPE, radius: 100, power: 0 },
  burst: 'XCA0',
  loop: FIRE_LOOP,
  soundAt: [800, 250],
  forwardTo: forwardTo ?? null,
  // Its EXTRAINFO: tiles and wood (CASA01A of MAPA0000 gives 17, 27, 17, 20, 1).
  debris: [
    { at: [x0 + 50, 250, 0], anim: 'TEJAGRIS' },
    { at: [x0 + 50, 250, 0], anim: 'MADERA' },
  ],
})

function world() {
  const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  return new World(mesh, [soldier('S1', 250, 220), soldier('S2', 150, 50)], {
    objects: [barrel('BARRIL1', 250), barrel('BARRIL2', 410), barrel('BARRIL3', 950, 250)],
    destructibles: [tree, part('CASA01A', 700), part('CASA01B', 800, 'CASA01A')],
    debrisSequences: { TEJAGRIS: ['TEJAGRIS', 'TEJAGRIS1'], MADERA: ['MADERAGRIS'] },
  })
}

describe('a barrel shot', () => {
  it('blows up on its tick, kills who its blast reaches, sets fire to the tree, and so on', () => {
    const w = world()
    const first = w.object('BARRIL1')!
    const second = w.object('BARRIL2')!
    const ruin = w.destructibles.find((d) => d.id === 'ARBOL01')!
    // A shot (MSGA_IMPACTO of type 0).
    expect(impactBarrel(first, IMPACT.shot)).toBe(true)
    expect(first.state).toBe(BARREL_STATE.hit)
    w.step()
    expect(first.exploded).toBe(true)
    expect(w.takeSounds()).toEqual([{ ...EXPLOSION_SOUND, at: [250, 150] }])
    expect(w.craters).toEqual([{ id: 'BARRIL1:crater', x: 250, y: 150, z: 0, sequence: 'GRANDE' }])
    // 70 from it, the soldier dies; 141 from it, the other does not.
    expect(w.unit('S1')!.death?.phase).toBe('dying')
    expect(w.unit('S2')!.death).toBeNull()
    // The tree, 80 from it, gives way; the second barrel, 160 from it, is out of its reach.
    expect(ruin.state).toBe(RUIN.burning)
    expect(second.state).toBe(BARREL_STATE.still)
    // The tree starts burning: its own blast (EXPLOTAVEH) reaches the second barrel, 80 from it.
    w.step()
    expect(ruin.step).toBe(2)
    expect(second.state).toBe(BARREL_STATE.hit)
    w.step()
    expect(second.exploded).toBe(true)
    // Its tiles, swapped once, on the fire's tick with the counter at .TIEMPO − 4: its fifth.
    expect(w.tileSwaps).toEqual([])
    for (let i = 0; i < SWAP_DELAY - 1; i++) w.step()
    expect(w.tileSwaps).toEqual([])
    w.step()
    expect(w.tileSwaps).toEqual(tree.swaps)
    for (let i = 0; i < 80 && ruin.state === RUIN.burning; i++) w.step()
    expect(ruin.state).toBe(RUIN.ruined)
    expect(w.tileSwaps).toEqual(tree.swaps)
  })

  it('a house is hit through its other part, and burns with its sound and its loop', () => {
    const w = world()
    const [a, b] = ['CASA01A', 'CASA01B'].map((id) => w.destructibles.find((d) => d.id === id)!)
    impactBarrel(w.object('BARRIL3')!, IMPACT.shot)
    w.step()
    // 50 from B, 150 from A: A burns, B only passed it on.
    expect(a!.state).toBe(RUIN.burning)
    expect(b!.state).toBe(RUIN.standing)
    w.takeSounds()
    expect(w.debris).toEqual([])
    w.step()
    expect(w.takeSounds()).toEqual([{ effect: 'XCA0', volume: 0.75, at: [800, 250] }])
    expect(a!.sound).toEqual({ effect: FIRE_LOOP, volume: 0.75 })
    // As it starts, 8 pieces of each of its materials (FUN_00483bd0), its ANM's sequences in turn.
    expect(w.debris.map((d) => d.sequence)).toEqual([
      ...Array.from({ length: 8 }, (_, i) => (i % 2 ? 'TEJAGRIS1' : 'TEJAGRIS')),
      ...Array.from({ length: 8 }, () => 'MADERAGRIS'),
    ])
    expect(w.debris.every((d) => d.fleeting && d.id.startsWith('CASA01A:debris:'))).toBe(true)
    // FUN_00483060(…, 0, 0, 1): no sparks, and sorted after the rest (bit 1 of its volume).
    expect(w.debris.every((d) => d.late && d.sparks === null)).toBe(true)
    expect(new Set(w.debris.map((d) => d.id)).size).toBe(16)
    // They fly from the next tick, and go once they stop.
    const at = w.debris.map((d) => [d.x, d.y, d.z])
    expect(at.every(([x, y]) => Math.abs(x! - 750) <= 20 && Math.abs(y! - 250) <= 20)).toBe(true)
    w.step()
    expect(w.debris.map((d) => [d.x, d.y, d.z])).not.toEqual(at)
    for (let i = 0; i < 300 && w.debris.length > 0; i++) w.step()
    expect(w.debris).toEqual([])
    for (let i = 0; i <= SWAP_DELAY; i++) w.step()
    expect(w.tileSwaps).toEqual(a!.swaps)
    // Neither the barrel nor the house shakes the screen.
    expect(w.shake).toBeNull()
  })
})

describe('a house that falls (acCasaLogica)', () => {
  it('kills who is inside when the house it names gives way, and lets nobody in again', () => {
    const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
    const mesh = buildNavMesh(gridSec(cells, 10, 3))
    const w = new World(mesh, [soldier('IN', 550, 50), soldier('OUT', 350, 50)], {
      objects: [barrel('BARRIL3', 950, 250)],
      destructibles: [part('CASA01A', 700), part('CASA01B', 800, 'CASA01A')],
      houses: [
        { id: 'ALBERGUE01', entry: [550, 50, 0], exit: [550, 50, 0], falls: 'CASA01A' },
        { id: 'BUNKER', entry: [350, 50, 0], exit: [350, 50, 0] },
      ],
    })
    const inside = w.unit('IN')!
    expect(w.linkEnter(inside, 'ALBERGUE01', [550, 50])).toBe(true)
    expect(inside.house).toBe('ALBERGUE01')
    impactBarrel(w.object('BARRIL3')!, IMPACT.shot)
    w.step()
    // CASA01A gives way (through its other part): who is inside dies (BOMBA, at once) and stays
    // inside, unseen.
    expect(w.destructibles.find((d) => d.id === 'CASA01A')!.state).toBe(RUIN.burning)
    expect(inside.death?.phase).toBe('dying')
    expect(inside.house).toBe('ALBERGUE01')
    // Its acCasa is gone: no way in for anyone. The other house is still there.
    const out = w.unit('OUT')!
    expect(w.linkEntry(out, 'ALBERGUE01')).toBeNull()
    expect(w.linkEntry(out, 'BUNKER')).toEqual({ point: [350, 50], house: true })
  })
})

describe('the volume an explosion is sorted with (FUN_00558d40)', () => {
  it("is its body's until it explodes; then the barrel's (−1, 40), the bomb's (20, 10)", () => {
    const w = world()
    const b = w.object('BARRIL1')!
    expect(explosionSort(b)).toBeNull()
    impactBarrel(b, IMPACT.shot)
    w.step()
    expect(explosionSort(b)).toEqual({ height: -1, radius: 40 })
    expect(explosionSort({ ...b, kind: 'bomb' })).toEqual(EXPLOSION_SORT.bomb)
    expect(EXPLOSION_SORT.bomb).toEqual({ height: 20, radius: 10 })
  })
})

// In the game only an element in the physics' list (`CHOC`) can have it (missionRuins): a tree of
// the VOL never does. Here the tree stands for one that does.
describe('what burns whoever touches it (.QUEMA)', () => {
  function burning(burns?: number) {
    const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
    const mesh = buildNavMesh(gridSec(cells, 10, 3))
    const w = new World(mesh, [soldier('NEAR', 340, 150), soldier('FAR', 150, 50)], {
      destructibles: [{ ...tree, burns }],
    })
    const d = w.destructibles[0]!
    hitDestructible(d, IMPACT.bomb, null)
    return { w, d, near: w.unit('NEAR')!, far: w.unit('FAR')! }
  }

  it('from the tick it gives way, FUEGO of .QUEMA every tick, to who touches it only', () => {
    const { w, near, far } = burning(40)
    // Its ProductorDanoDef is kept from its first tick of the mission: it burns from the first.
    w.step()
    expect(near.energy!.current).toBe(60)
    w.step()
    expect(near.energy!.current).toBe(20)
    w.step()
    expect(near.death?.phase).toBe('dying')
    expect(far.energy!.current).toBe(100)
  })

  it('until the fire is over and its receptor takes it out of the physics list', () => {
    const { w, d, near } = burning(1)
    let expected = 100
    for (let t = 0; t < 200; t++) {
      const was = d.state
      w.step()
      if (was === RUIN.burning) expected--
      expect(near.energy!.current).toBe(expected)
    }
    expect(d.state).toBe(RUIN.ruined)
    // .TIEMPO 50 of fire, then the last flames.
    expect(100 - expected).toBeGreaterThan(50)
  })

  it('not a camouflaged one: ClassAUCamuflarse takes it out of the physics list', () => {
    const { w, near } = burning(40)
    near.camouflaged = true
    w.step()
    w.step()
    expect(near.energy!.current).toBe(100)
  })

  it('without .QUEMA (all of the game data) it burns nobody', () => {
    const { w, near } = burning()
    for (let i = 0; i < 10; i++) w.step()
    expect(near.energy!.current).toBe(100)
    expect(near.death).toBeNull()
  })
})
