import { describe, expect, it } from 'vitest'

import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import type { ObjectInit } from '../objects'
import { SCOPE_SOUND } from '../sound'
import type { VerbTarget } from '../verbAction'
import { verbShown } from '../verbs'
import { GUN_STATE, type Unit, type UnitInit, World } from '../world'
import type { Sim } from '../world/internals'
import { sightTargets } from '../world/soldiers/seeing'
import { lines, run, sentry, SNIPER, sniper, soldier, worldOn } from './fixtures'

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

  it('cools down 10 ticks: a tap then only turns him, and he can shoot again from the 11th on', () => {
    const w = field([sniper(550), soldier('S', 950), soldier('T', 150)])
    const a = w.unit('A')!
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(rounds(a)).toBe(4)
    run(w, 4)
    tap(w, at(w, 'T'))
    // T+5 to T+10.
    for (let i = 5; i <= 10; i++) {
      w.step()
      expect(state(a)).toBe(GUN_STATE.cooling)
      expect(w.weaponReady('A')).toBe(false)
    }
    expect(a.angle).toBe(180)
    w.step()
    expect(state(a)).toBe(GUN_STATE.out)
    expect(w.weaponReady('A')).toBe(true)
    run(w, 5)
    expect(rounds(a)).toBe(4)
    expect(w.unit('T')!.energy?.current).toBe(100)
    expect(lines(w)).toEqual([])
    tap(w, at(w, 'T'))
    w.step()
    expect(rounds(a)).toBe(3)
    expect(w.unit('T')!.energy?.current).toBe(0)
  })

  it('the last round: the verb goes with it, and 12 ticks later he puts the rifle away, saying IM', () => {
    const w = field([sniper(150, 150, 'A', { ...SNIPER, ammo: { MIRILLA: 1 } }), soldier('S', 600)])
    const a = w.unit('A')!
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(rounds(a)).toBe(0)
    expect(verbShown(a.kit!, 'MIRILLA')).toBe(false)
    run(w, 11)
    expect(state(a)).toBe(GUN_STATE.out)
    expect(lines(w)).toEqual([])
    w.step()
    expect(a.verb).toMatchObject({ verb: 'MIRILLA', phase: 'end', state: GUN_STATE.none })
    expect(a.kit!.running).toBeNull()
    expect(a.height).toBe(40)
    expect(lines(w)).toEqual(['IM'])
  })

  it('halves his height while it is out: a step of 30 by him stops his shot and not the pistol', () => {
    const w = worldOn([sniper(50), soldier('S', 340)], (c) => (c === 1 ? { bz: 30 } : {}))
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'PISTOLA' })
    run(w, 7)
    expect(a.height).toBe(40)
    expect(w.weaponBlocked('A', at(w, 'S'))).toBeNull()
    drawn(w)
    expect(a.height).toBe(20)
    expect(sightTargets(w as unknown as Sim).find((t) => t.id === 'A')?.height).toBe(20)
    expect(w.weaponBlocked('A', at(w, 'S'))).toBe('line')
    tap(w, at(w, 'S'))
    w.step()
    expect(lines(w)).toEqual(['IM'])
    expect(rounds(a)).toBe(5)
    rifle(w)
    w.step()
    expect(a.height).toBe(40)
  })

  it('falls with his whole height, however he dies with it out', () => {
    const w = field([sniper(150)])
    const a = w.unit('A')!
    drawn(w)
    w.impact(a, { type: 1, power: 0, from: null })
    w.step()
    expect(a.verb?.phase).toBe('end')
    expect(a.height).toBe(40)
  })

  it('crouched, gets up at once to draw it, and stays standing once it is put away', () => {
    const w = field([sniper(150)])
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    run(w, 20)
    expect(a.crouched).toBe(true)
    rifle(w)
    w.step()
    expect(a).toMatchObject({ crouched: false, transition: null, height: 20 })
    run(w, 7)
    rifle(w)
    run(w, 2)
    expect(a).toMatchObject({ crouched: false, height: 40 })
  })

  it('goes past whoever is on the line: it neither stops at him nor hurts him', () => {
    const w = field([sniper(150), soldier('M', 400), soldier('S', 600)])
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(w.unit('M')!.energy?.current).toBe(100)
    expect(w.unit('S')!.energy?.current).toBe(0)
  })

  it('saved while it cools down, it is back out in the same tick as if it had not been', () => {
    const make = () => field([sniper(150), soldier('S', 600)])
    const w = make()
    drawn(w)
    tap(w, at(w, 'S'))
    run(w, 6)
    const other = make()
    other.restore(JSON.parse(JSON.stringify(w.dump())))
    const b = other.unit('A')!
    expect(b.height).toBe(20)
    expect(state(b)).toBe(GUN_STATE.cooling)
    for (let i = 6; i <= 12; i++) {
      w.step()
      other.step()
      expect(state(b)).toBe(i < 11 ? GUN_STATE.cooling : GUN_STATE.out)
      expect(JSON.stringify(other.dump())).toBe(JSON.stringify(w.dump()))
    }
  })

  it('touched in a vehicle does nothing yet: it is over at once and fires nothing', () => {
    const w = field([sniper(150), soldier('S', 600)])
    const a = w.unit('A')!
    a.aboard = { craft: 'RAFT', seat: 1, pilot: false }
    rifle(w)
    w.step()
    tap(w, at(w, 'S'))
    w.step()
    expect(a.verb).toMatchObject({ phase: 'end', weapon: null })
    expect(a.kit!.running).toBeNull()
    expect(a.height).toBe(40)
    expect(rounds(a)).toBe(5)
    expect(w.unit('S')!.energy?.current).toBe(100)
  })
})
