import { describe, expect, it } from 'vitest'

import { buildNavMesh } from '../nav/navMesh'
import { ObstacleField } from '../nav/obstacles'
import { gridSec, type CellSpec } from '../nav/__tests__/fixtures'
import {
  canSee,
  classify,
  FL,
  MAX_SEEN,
  sightPass,
  VISIBLE_MASK_SOLDIER,
  type SightTarget,
} from '../sight'
import type { VisionCone } from '../vision'
import type { UnitInit } from '../world'
import { beret, COMANDO, lines, run, seq, sentry, until, world } from './fixtures'

/** The green beret with the camouflage. */
const hider = (x: number): UnitInit => ({
  ...beret(x),
  sequences: { ...COMANDO, CAMUFLARSE: seq('CAMUFLARSE', 19, 0, 60, false) },
  kit: {
    items: [{ token: 'IT_CAMUFLARSE', available: true }],
    actions: [{ name: 'auGoto', charisma: 200 }],
  },
})

/** Ten cells of 100 × 100 in a row, ground unless `spec` says otherwise (null: no cell). */
function row(spec: (c: number) => Partial<CellSpec> | null = () => ({})) {
  const cells: CellSpec[] = []
  for (let c = 0; c < 10; c++) {
    const s = spec(c)
    if (s) cells.push({ c, r: 0, ...s })
  }
  return buildNavMesh(gridSec(cells, 10, 1))
}

/** A soldier's cone at (950, 50), looking west, 800 long and 70° wide. */
const cone: VisionCone = { x: 950, y: 50, z: 29, angle: 180, range: 800, aperture: 70, near: 400 }
const viewer = { id: 'S', sector: 9 }

const ally = (x: number, y = 50, flags = 0): SightTarget => ({
  id: 'A',
  x,
  y,
  z: 0,
  radius: 10,
  height: 40,
  side: 2,
  flags: FL.ALLY | flags,
})

describe('canSee', () => {
  const mesh = row()

  it('sees a commando standing within the range, not at it', () => {
    expect(canSee(cone, viewer, ally(950 - 799), mesh, null)).toBe('ok')
    expect(canSee(cone, viewer, ally(950 - 800), mesh, null)).toBe('range')
  })

  it('sees one crouched or diving only within half the range', () => {
    for (const flag of [FL.CROUCHED, FL.DIVING]) {
      expect(canSee(cone, viewer, ally(950 - 0.6 * 800, 50, flag), mesh, null)).toBe('range')
      expect(canSee(cone, viewer, ally(950 - 0.4 * 800, 50, flag), mesh, null)).toBe('ok')
    }
  })

  it('does not see behind the cone', () => {
    const behind = { ...cone, x: 500, angle: 0 }
    expect(canSee(behind, viewer, ally(400), mesh, null)).toBe('angle')
  })

  it('sees one just out of an edge whose radius is within it', () => {
    // 35° to the side at 300: the edge passes `side` from the centre line.
    const depth = 300
    const side = depth * Math.tan((35 * Math.PI) / 180)
    // Its centre 5 out of the edge, measured across the edge.
    const out = 5 / Math.cos((35 * Math.PI) / 180)
    // Ten by ten cells, the soldier in the middle row of the east side.
    const cells: CellSpec[] = []
    for (let i = 0; i < 100; i++) cells.push({ c: i % 10, r: Math.floor(i / 10) })
    const field = buildNavMesh(gridSec(cells, 10, 10))
    const wide = { ...cone, y: 450 }
    const at = { id: 'S', sector: 49 }
    const t = ally(950 - depth, 450 + side + out)
    expect(canSee(wide, at, t, field, null)).toBe('ok')
    expect(canSee(wide, at, { ...t, radius: 4 }, field, null)).toBe('angle')
  })

  it('does not see through a trunk (CHOQ) nor a wall (SEC 0x10)', () => {
    const trunk = new ObstacleField([
      { x: 600, y: 50, z: 0, height: 60, polygon: null, radius: 10 },
    ])
    expect(canSee(cone, viewer, ally(400), mesh, trunk)).toBe('line')
    const walled = row((c) => (c === 6 ? { flags: 384 | 0x10 } : {}))
    expect(canSee(cone, viewer, ally(400), walled, null)).toBe('line')
  })

  it('leaves out a live German that does not attack, and sees a dead one', () => {
    const german: SightTarget = { ...ally(600), side: 1, flags: 0 }
    expect(canSee(cone, viewer, german, mesh, null)).toBe('mask')
    const dead = { ...german, flags: FL.DEAD | FL.DEAD_GERMAN }
    expect(canSee(cone, viewer, dead, mesh, null)).toBe('ok')
    expect(VISIBLE_MASK_SOLDIER & FL.GERMAN_ATTACKING).not.toBe(0)
  })
})

describe('sightPass', () => {
  it('keeps the nearest 16 it sees, and not itself', () => {
    const mesh = row()
    const many = Array.from({ length: 20 }, (_, i) => ({ ...ally(900 - i * 10), id: `A${i}` }))
    const self: SightTarget = { ...ally(950), id: 'S', side: 1, flags: FL.GERMAN_ATTACKING }
    const seen = sightPass(cone, viewer, [...many.reverse(), self], mesh, null)
    expect(seen).toHaveLength(MAX_SEEN)
    expect(seen.map((t) => t.id)).toEqual(Array.from({ length: 16 }, (_, i) => `A${i}`))
  })
})

describe('classify', () => {
  it('reads the elements as the watcher does', () => {
    expect(classify(ally(0))).toBe('enemy')
    // Dead or alive, a commando is an enemy to the watcher: the brain tells them apart.
    expect(classify({ ...ally(0), flags: FL.DEAD | FL.DEAD_ALLY })).toBe('enemy')
    expect(classify({ ...ally(0), side: 1, flags: FL.DEAD | FL.DEAD_GERMAN })).toBe('deadGerman')
    expect(classify({ ...ally(0), side: 1, flags: FL.GERMAN_ATTACKING })).toBe('germanAttacking')
    expect(classify({ ...ally(0), side: 0, flags: FL.FOOTPRINT })).toBe('footprint')
    expect(classify({ ...ally(0), side: 0, flags: FL.DECOY })).toBe('decoy')
  })
})

describe('the soldiers see in the world', () => {
  it('marks a commando seen from the next tick, and so it cannot camouflage', () => {
    // On snow: the green beret could camouflage there.
    const w = world([hider(150), sentry('S', 850, 150, { brain: null })], [], () => 2)
    const a = w.unit('A')!
    expect(a.seen).toBe(false)
    w.step()
    expect(w.unit('S')!.sight!.seen).toEqual(['A'])
    expect(a.seen).toBe(true)
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    w.step()
    expect(lines(w)).toContain('IM')
    expect(a.camouflaged).toBe(false)
  })

  it('does not see a camouflaged commando at any distance', () => {
    const w = world([hider(150), sentry('S', 850, 150, { angle: 0, brain: null })], [], () => 2)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    until(w, () => a.camouflaged)
    // The soldier turns round and walks up to it.
    w.command({ type: 'moveTo', unit: 'S', x: 200, y: 150, run: false })
    until(w, () => w.unit('S')!.path.length === 0)
    run(w, 2)
    expect(w.unit('S')!.sight!.seen).toEqual([])
    expect(a.seen).toBe(false)
  })
})
