import { describe, expect, it } from 'vitest'

import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import type { ObjectInit } from '../objects'
import { SCOPE_SOUND } from '../sound'
import type { VerbTarget } from '../verbAction'
import { GUN_STATE, type Unit, type UnitInit, World } from '../world'
import { lines, run, sentry, sniper, soldier } from './fixtures'

/** Thirteen cells of 100 × 100 by three rows: room for a shot of 1000. */
function field(units: UnitInit[], objects: ObjectInit[] = []) {
  const cells = Array.from({ length: 39 }, (_, i) => ({ c: i % 13, r: Math.floor(i / 13) }))
  return new World(buildNavMesh(gridSec(cells, 13, 3)), units, { objects })
}

/** Touches the rifle's verb: draws it, or puts it away. */
const rifle = (w: World, unit = 'A') => w.command({ type: 'verb', unit, verb: 'MIRILLA' })
/** A shot with the rifle out. */
const tap = (w: World, target: VerbTarget, unit = 'A') =>
  w.command({ type: 'verb', unit, verb: 'MIRILLA', target })
const at = (w: World, id: string): VerbTarget => {
  const t = w.unit(id)!
  return { x: t.x, y: t.y, unit: t.id, object: null }
}
const ground = (x: number, y = 150): VerbTarget => ({ x, y, unit: null, object: null })

/** Draws the rifle and waits until it is out (6 ticks of DESENFUNDARIFLE, then one more). */
function drawn(w: World, unit = 'A') {
  rifle(w, unit)
  run(w, 7)
  w.takeSaid()
  w.takeSounds()
}
const state = (u: Unit) => u.verb?.state
const rounds = (u: Unit) => u.kit!.ammo.MIRILLA

describe("the sniper's rifle", () => {
  it('drawn: DESENFUNDARIFLE, NM and the verb running; once out, APUNTARIFLE; put away, NM', () => {
    const w = field([sniper(150)])
    const a = w.unit('A')!
    rifle(w)
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(a.pose).toEqual({ name: 'DESENFUNDARIFLE', speed: 1 })
    expect(a.kit!.running).toBe('MIRILLA')
    expect(a.verb).toMatchObject({ verb: 'MIRILLA', phase: 'hold', state: GUN_STATE.out })
    run(w, 6)
    expect(a.pose).toEqual({ name: 'APUNTARIFLE', speed: 1 })
    rifle(w)
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(a.kit!.running).toBeNull()
    expect(a.pose).toBeNull()
    expect(rounds(a)).toBe(5)
  })

  it('kills a soldier at 450 with one shot and one round, and nobody hears it', () => {
    // Both look the other way: T, beyond, does not see him fall either.
    const w = field([
      sniper(150),
      sentry('S', 600, 150, { angle: 0, ears: true }),
      sentry('T', 800, 250, { angle: 0, ears: true }),
    ])
    const a = w.unit('A')!
    const s = w.unit('S')!
    const t = w.unit('T')!
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(s.energy?.current).toBe(0)
    expect(s.death?.phase).toBe('dying')
    expect(rounds(a)).toBe(4)
    expect(w.takeSounds()).toContainEqual({ ...SCOPE_SOUND, at: [a.x, a.y] })
    expect(a.pose).toEqual({ name: 'DISPARARIFLE', speed: 1 })
    expect(w.flashes).toEqual([])
    expect(w.noises).toEqual([])
    expect(w.lastShot).toMatchObject({ shooter: 'A', target: 'S', outcome: 'hit' })
    expect(lines(w)).toEqual([])
    const { alert } = t
    for (let i = 0; i < 30; i++) {
      w.step()
      expect(w.noises).toEqual([])
    }
    expect(t).toMatchObject({ x: 800, y: 250, angle: 0, alert })
  })

  it('at the ground, hurts nobody on the way: a round, the dust and the PING, heard within 125', () => {
    const w = field([
      sniper(150),
      sentry('S', 580, 150, { angle: 0, ears: true }),
      sentry('NEAR', 700, 150, { angle: 0, ears: true }),
      sentry('FAR', 730, 150, { angle: 0, ears: true }),
    ])
    drawn(w)
    tap(w, ground(600))
    w.step()
    expect(w.unit('S')!.energy?.current).toBe(100)
    expect(rounds(w.unit('A')!)).toBe(4)
    expect(w.flashes.map((f) => [f.anim, f.x])).toEqual([['DISPFALL', 600]])
    expect(w.noises.map((n) => [n.code, n.at[0]])).toEqual([['PING', 600]])
    expect(w.lastShot).toMatchObject({ target: null, outcome: 'miss' })
    const heard = new Set<string>()
    for (let i = 0; i < 3; i++) {
      for (const u of w.units) if (u.heard?.some((n) => n.code === 'PING')) heard.add(u.id)
      w.step()
    }
    expect([...heard].sort()).toEqual(['NEAR', 'S'])
  })

  it('reaches 1000 between the two shot points; at 1000.2 it says IM and spends nothing', () => {
    const shoot = (distance: number) => {
      // The sniper's shot point is 20 below the soldier's.
      const w = field([sniper(150), soldier('S', 150 + Math.sqrt(distance ** 2 - 20 ** 2))])
      drawn(w)
      const target = at(w, 'S')
      const blocked = w.weaponBlocked('A', target)
      expect(w.weaponReady('A')).toBe(true)
      tap(w, target)
      w.step()
      return { blocked, lines: lines(w), rounds: rounds(w.unit('A')!), shot: w.lastShot?.outcome }
    }
    expect(shoot(1000)).toEqual({ blocked: null, lines: [], rounds: 4, shot: 'hit' })
    expect(shoot(1000.2)).toEqual({ blocked: 'range', lines: ['IM'], rounds: 5, shot: 'range' })
  })
})
