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
  impactCounts,
  type DestructibleInit,
} from '../destructible'
import { IMPACT } from '../explosion'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { BARREL_STATE, impactBarrel, type ObjectInit } from '../objects'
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
})

function world() {
  const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  return new World(mesh, [soldier('S1', 250, 220), soldier('S2', 150, 50)], {
    objects: [barrel('BARRIL1', 250), barrel('BARRIL2', 410), barrel('BARRIL3', 950, 250)],
    destructibles: [tree, part('CASA01A', 700), part('CASA01B', 800, 'CASA01A')],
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
    w.step()
    expect(w.takeSounds()).toEqual([{ effect: 'XCA0', volume: 0.75, at: [800, 250] }])
    expect(a!.sound).toEqual({ effect: FIRE_LOOP, volume: 0.75 })
    for (let i = 0; i <= SWAP_DELAY; i++) w.step()
    expect(w.tileSwaps).toEqual(a!.swaps)
  })
})
