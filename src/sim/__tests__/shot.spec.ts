import { describe, expect, it } from 'vitest'

import { buildNavMesh } from '../nav/navMesh'
import { ObstacleField } from '../nav/obstacles'
import { gridSec, type CellSpec } from '../nav/__tests__/fixtures'
import {
  aimShot,
  bulletShot,
  clampToRange,
  commandoBullet,
  PISTOL_SHOT,
  resolveShot,
  shotBlocked,
  shotLine,
  shotPoint,
  type ShotSink,
  type Vec3,
} from '../shot'

/** Ten cells of 100 × 100 in a row, ground unless `spec` says otherwise (null: no cell). */
function row(spec: (c: number) => Partial<CellSpec> | null = () => ({})) {
  const cells: CellSpec[] = []
  for (let c = 0; c < 10; c++) {
    const s = spec(c)
    if (s) cells.push({ c, r: 0, ...s })
  }
  return buildNavMesh(gridSec(cells, 10, 1))
}

const trunk = (x: number, y = 50, z = 0, height = 60) =>
  new ObstacleField([{ x, y, z, height, polygon: null, radius: 10 }])

const from: Vec3 = [50, 50, 40]

describe('shotPoint and clampToRange', () => {
  it('aims from and at the height of the eyes', () => {
    expect(shotPoint({ x: 10, y: 20, z: 5, height: 40 })).toEqual([10, 20, 45])
  })

  it('brings a point farther than the range back to it along the same line', () => {
    expect(clampToRange([0, 0, 0], [300, 400, 0], 300)).toEqual({
      to: [180, 240, 0],
      clamped: true,
    })
    expect(clampToRange([0, 0, 0], [3, 4, 0], 300)).toEqual({ to: [3, 4, 0], clamped: false })
  })
})

describe('shotLine', () => {
  it('is free over flat ground', () => {
    expect(shotLine(row(), null, from, [750, 50, 40], 0)).toEqual({ clear: true, t: 1 })
  })

  it('stops at an edge with no neighbour', () => {
    const mesh = row((c) => (c === 4 ? null : {}))
    const line = shotLine(mesh, null, from, [750, 50, 40], 0)
    expect(line.clear).toBe(false)
    expect(line.t).toBeCloseTo(350 / 700, 6)
  })

  it('stops at a neighbour that hides what is behind (0x10)', () => {
    const mesh = row((c) => (c === 4 ? { flags: 384 | 0x10 } : {}))
    const line = shotLine(mesh, null, from, [750, 50, 40], 0)
    expect(line.clear).toBe(false)
    expect(line.t).toBeCloseTo(350 / 700, 6)
  })

  it('stops where the ground rises above the line, and not where the line passes over it', () => {
    const step = row((c) => (c === 4 ? { bz: 50 } : {}))
    expect(shotLine(step, null, from, [750, 50, 40], 0)).toMatchObject({ clear: false })
    expect(shotLine(step, null, [50, 50, 80], [750, 50, 80], 0)).toEqual({ clear: true, t: 1 })
    // Going down from the top of it.
    const top = shotLine(step, null, [450, 50, 90], [750, 50, 40], 4)
    expect(top).toEqual({ clear: true, t: 1 })
  })

  it('is stopped by a trunk of the CHOQ, not by one it passes over', () => {
    const line = shotLine(row(), trunk(400), from, [750, 50, 40], 0)
    expect(line.clear).toBe(false)
    expect(line.t).toBeCloseTo(340 / 700, 6)
    expect(shotLine(row(), trunk(400, 50, 0, 30), from, [750, 50, 40], 0).clear).toBe(true)
  })

  it('is not stopped by water, shallow or deep, nor by ground nobody walks on', () => {
    const mesh = row((c) =>
      c === 3 ? { typeId: 1 } : c === 4 ? { typeId: 3 } : c === 5 ? { flags: 388 } : {},
    )
    expect(shotLine(mesh, null, from, [750, 50, 40], 0)).toEqual({ clear: true, t: 1 })
  })
})

describe('shotBlocked', () => {
  it('says range past 300.1 in 3D, line without a free one', () => {
    const mesh = row()
    expect(shotBlocked(mesh, null, from, [350, 50, 40], 0, 300)).toBeNull()
    expect(shotBlocked(mesh, null, from, [350.1, 50, 40], 0, 300)).toBeNull()
    expect(shotBlocked(mesh, null, from, [351, 50, 40], 0, 300)).toBe('range')
    expect(shotBlocked(mesh, null, from, [350, 50, 50], 0, 300)).toBe('range')
    expect(shotBlocked(mesh, trunk(200), from, [350, 50, 40], 0, 300)).toBe('line')
  })
})

describe('aimShot and resolveShot', () => {
  const sink = () => {
    const calls: unknown[] = []
    const s: ShotSink = {
      impact: (target, impact) => calls.push(['impact', target, impact]),
      effect: (anim, sequence, at) => calls.push(['effect', anim, sequence, at]),
      sound: (sound) => calls.push(['sound', sound]),
    }
    return { s, calls }
  }

  it('reaches the element with a free line in range: the impact and the sound, no dust', () => {
    const record = aimShot(
      row(),
      null,
      PISTOL_SHOT,
      { id: 'A', sector: 0 },
      from,
      [250, 50, 40],
      'S',
    )
    expect(record).toMatchObject({ hit: 'S', to: [250, 50, 40], impact: { type: 0, power: 40 } })
    expect(record.noise).toEqual({ kind: 3, code: 'PIPA' })
    const { s, calls } = sink()
    resolveShot(s, record)
    expect(calls).toEqual([
      ['impact', 'S', { type: 0, power: 40, from: 'A' }],
      ['sound', { effect: 'PIPA', volume: 0.75, at: [50, 50] }],
    ])
  })

  it('cut by a trunk reaches nobody and raises the dust where it stops', () => {
    const record = aimShot(
      row(),
      trunk(150),
      PISTOL_SHOT,
      { id: 'A', sector: 0 },
      from,
      [250, 50, 40],
      'S',
    )
    expect(record.hit).toBeNull()
    expect(record.to[0]).toBeCloseTo(140, 6)
    const { s, calls } = sink()
    resolveShot(s, record)
    expect(calls[0]).toEqual(['effect', 'DISPFALL', 'ANDAR', record.to])
    expect(calls[1]).toMatchObject(['sound', { effect: 'PIPA' }])
  })

  it('past its range reaches nobody and ends at the range', () => {
    const record = aimShot(
      row(),
      null,
      PISTOL_SHOT,
      { id: 'A', sector: 0 },
      from,
      [450, 50, 40],
      'S',
    )
    expect(record).toMatchObject({ hit: null, to: [350, 50, 40] })
  })

  it('at a point reaches nobody', () => {
    const record = aimShot(
      row(),
      null,
      PISTOL_SHOT,
      { id: 'A', sector: 0 },
      from,
      [250, 50, 0],
      null,
    )
    expect(record).toMatchObject({ hit: null, to: [250, 50, 0] })
    expect(record.missEffect).toEqual({ anim: 'DISPFALL', sequence: 'ANDAR' })
  })
})

describe('the bullets of the submachine guns', () => {
  const shooter = { id: 'D', sector: 0 }

  it("the commando's: no element, MET1, its dust 100 to anyone, once", () => {
    const r = commandoBullet(row(), null, shooter, from, [350, 50, 0])
    expect(r).toMatchObject({
      hit: null,
      to: [350, 50, 0],
      noise: { kind: 3, code: 'MET1' },
      sound: null,
      missEffect: { anim: 'DISPFALL', sequence: 'ANDAR' },
      puff: { power: 100, type: 0, side: null, once: true, from: 'D' },
    })
  })

  it("the commando's is cut short by the line: its dust falls on the trunk", () => {
    const r = commandoBullet(row(), trunk(200), shooter, from, [350, 50, 0])
    expect(r.to[0]).toBeLessThan(200)
  })

  it("the soldier's: 30, to the allies only (side 2), once; it ends at the feet", () => {
    const r = bulletShot(row(), null, shooter, from, 0, 300, [0, 0], 0, 40)
    expect(r.to).toEqual([350, 50, 0])
    expect(r.puff).toEqual({ power: 30, type: 0, side: 2, once: true, from: 'D' })
    expect(r.noise).toBeNull()
  })

  it("the soldier's tests the line to the target's top, and goes back to the feet by as much", () => {
    // A trunk 30 high: the line to the feet crosses it; the one to the top (40), over it, not.
    const low = trunk(200, 50, 0, 30)
    expect(bulletShot(row(), low, shooter, from, 0, 300, [0, 0], 0, 40).to).toEqual([350, 50, 0])
    const cut = bulletShot(row(), low, shooter, from, 0, 300, [0, 0], 0, 0)
    expect(cut.to[0]).toBeLessThan(200)
    // Cut, it goes back to the feet's line by as much.
    expect(cut.to[2]).toBeCloseTo(40 - (40 * (cut.to[0] - 50)) / 300, 6)
  })

  it('the pistol and the rifle raise no dust that hits', () => {
    expect(aimShot(row(), null, PISTOL_SHOT, shooter, from, [350, 50, 40], null).puff).toBeNull()
  })
})
