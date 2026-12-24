import { describe, expect, it } from 'vitest'

import { PISTOL_SOUND, WOUND_SOUND } from '../sound'
import type { VerbTarget } from '../verbAction'
import { PISTOL, GUN_STATE, type Unit, type World } from '../world'
import {
  armed,
  barrel,
  BERET,
  beret,
  lines,
  MARINE,
  marine,
  run,
  soldier,
  until,
  world,
  worldOn,
} from './fixtures'

const ARMED_BERET = armed(BERET)
const gunner = (x: number, y = 150) => beret(x, y, 'A', ARMED_BERET)

/** Touches the pistol's verb (no target: draw it, or put it away). */
const pistol = (w: World, unit = 'A') => w.command({ type: 'verb', unit, verb: 'PISTOLA' })

/** A tap on the map with the pistol out. */
const tap = (w: World, target: VerbTarget, unit = 'A') =>
  w.command({ type: 'verb', unit, verb: 'PISTOLA', target })

/** A tap on the character `id`'s body. */
const at = (w: World, id: string): VerbTarget => {
  const t = w.unit(id)!
  return { x: t.x, y: t.y, unit: t.id, object: null }
}

/** Draws the pistol and waits until it is out (6 ticks of DESENFUNDAPISTOLA, then one more). */
function drawn(w: World, unit = 'A') {
  pistol(w, unit)
  run(w, 7)
  w.takeSaid()
  w.takeSounds()
}

const state = (u: Unit) => u.verb?.state

describe('the pistol', () => {
  it('drawn: DESENFUNDAPISTOLA, NM, the verb running, the walk stopped', () => {
    const w = world([gunner(150), soldier('S', 850)])
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'A', x: 750, y: 150, run: false })
    run(w, 3)
    w.takeSaid()
    pistol(w)
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(a.path).toEqual([])
    expect(a.pose).toEqual({ name: 'DESENFUNDAPISTOLA', speed: 1 })
    expect(a.kit!.running).toBe('PISTOLA')
    expect(a.verb).toMatchObject({ verb: 'PISTOLA', phase: 'hold', state: GUN_STATE.out })
    // The other verbs still show; a tap on the map does not walk it.
    w.command({ type: 'moveTo', unit: 'A', x: 750, y: 150, run: false })
    run(w, 6)
    expect(a.path).toEqual([])
    expect(a.pose).toEqual({ name: 'APUNTAPISTOLA', speed: 1 })
  })

  it('drawn while carrying a barrel puts it down first', () => {
    const w = world([gunner(150)], [barrel('BARRIL1', 190)])
    const a = w.unit('A')!
    w.command({ type: 'use', unit: 'A', object: 'BARRIL1' })
    until(w, () => w.object('BARRIL1')!.holder === 'A')
    w.takeSaid()
    pistol(w)
    w.step()
    expect(w.object('BARRIL1')!.holder).toBeNull()
    expect(a.barrel?.state).toBe(0)
    expect(lines(w)).toEqual(['NM', 'NM'])
    expect(a.kit!.running).toBe('PISTOLA')
  })

  it('hits a soldier 200 away in the tick it faces him: 40 of energy, HERIDO1 and HERI; he falls at the third', () => {
    const w = world([gunner(150), soldier('S', 350)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    const ammo = { ...a.kit!.ammo }
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(s.energy).toEqual({ current: 60, max: 100 })
    expect(s.pose).toEqual({ name: 'HERIDO1', speed: 1 })
    expect(w.takeSounds()).toEqual([
      { ...WOUND_SOUND, at: [s.x, s.y] },
      { ...PISTOL_SOUND, at: [a.x, a.y] },
    ])
    expect(w.flashes).toMatchObject([
      { anim: 'DISPARO', sequence: 'DISPAROPISTOLA', x: a.x, y: a.y, angle: 0, shooter: 'A' },
    ])
    expect(a.pose).toEqual({ name: 'DISPARAPISTOLA', speed: 1 })
    expect(state(a)).toBe(GUN_STATE.cooling)
    expect(w.lastShot).toMatchObject({ shooter: 'A', target: 'S', outcome: 'hit' })
    // One tick of cooling down, and out in the one after it.
    w.step()
    expect(state(a)).toBe(GUN_STATE.cooling)
    w.step()
    expect(state(a)).toBe(GUN_STATE.out)
    tap(w, at(w, 'S'))
    w.step()
    expect(s.energy?.current).toBe(20)
    run(w, 2)
    tap(w, at(w, 'S'))
    w.step()
    expect(s.energy?.current).toBe(0)
    expect(s.death?.phase).toBe('dying')
    w.step()
    expect(s.death?.phase).toBe('falling')
    expect(a.kit!.ammo).toEqual(ammo)
    expect(lines(w)).toEqual([])
    // The flash goes once its 4 ticks are over.
    run(w, 4)
    expect(w.flashes).toEqual([])
  })

  it('aimed at while it draws, shoots once it is drawn: 6 ticks after the start', () => {
    const w = world([gunner(150), soldier('S', 350)])
    const s = w.unit('S')!
    pistol(w)
    w.step()
    tap(w, at(w, 'S'))
    w.step()
    expect(w.unit('A')!.verb?.state).toBe(GUN_STATE.aiming)
    expect(until(w, () => s.energy!.current < 100)).toBe(5)
  })

  it('at a soldier behind it, turns 45° a tick and shoots once within 5°', () => {
    const w = world([gunner(450), soldier('S', 250)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    drawn(w)
    tap(w, at(w, 'S'))
    const angles: number[] = []
    const ticks = until(w, () => {
      angles.push(a.angle)
      return s.energy!.current < 100
    })
    expect(ticks).toBe(4)
    expect(angles).toEqual([0, 315, 270, 225, 180])
    expect(a.angle).toBe(180)
  })

  it('shoots after waiting 4 ticks for the turn, facing or not', () => {
    const w = world([gunner(450), soldier('S', 250)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    drawn(w)
    tap(w, at(w, 'S'))
    // Something keeps it from turning.
    const ticks = until(w, () => {
      a.angle = 0
      return s.energy!.current < 100
    })
    expect(ticks).toBe(PISTOL.AIM_WAIT + 1)
  })

  it('a tap while cooling down only turns it: that shot is lost', () => {
    const w = world([gunner(450), soldier('S', 650), soldier('T', 250)])
    const a = w.unit('A')!
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(state(a)).toBe(GUN_STATE.cooling)
    tap(w, at(w, 'T'))
    run(w, 10)
    expect(a.angle).toBe(180)
    expect(w.unit('T')!.energy?.current).toBe(100)
    expect(state(a)).toBe(GUN_STATE.out)
  })

  it('out of range (301 in 3D), says IM and does not shoot; the weapon stays out', () => {
    const w = world([gunner(150), soldier('S', 451)])
    const a = w.unit('A')!
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(lines(w)).toEqual(['IM'])
    expect(w.takeSounds()).toEqual([])
    expect(w.flashes).toEqual([])
    expect(w.unit('S')!.energy?.current).toBe(100)
    expect(state(a)).toBe(GUN_STATE.out)
    expect(a.kit!.running).toBe('PISTOLA')
    expect(w.lastShot).toMatchObject({ outcome: 'range' })
  })

  it('behind a wall or a trunk, says IM and does not shoot', () => {
    const wall = worldOn([gunner(150), soldier('S', 450)], (c) => (c === 3 ? null : {}))
    drawn(wall)
    tap(wall, at(wall, 'S'))
    wall.step()
    expect(lines(wall)).toEqual(['IM'])
    expect(wall.unit('S')!.energy?.current).toBe(100)
    expect(wall.lastShot).toMatchObject({ outcome: 'line' })

    const trunk = worldOn([gunner(150), soldier('S', 350)], () => ({}), [
      { x: 250, y: 150, z: 0, height: 80, polygon: null, radius: 15 },
    ])
    drawn(trunk)
    tap(trunk, at(trunk, 'S'))
    trunk.step()
    expect(lines(trunk)).toEqual(['IM'])
    expect(trunk.takeSounds()).toEqual([])
  })

  it('tells before the tap whether it could shoot there: out of range, the line cut, or yes', () => {
    const w = world([gunner(150), soldier('S', 451), soldier('T', 400)])
    expect(w.weaponBlocked('A', at(w, 'T'))).toBeNull()
    drawn(w)
    expect(w.weaponBlocked('A', at(w, 'S'))).toBe('range')
    expect(w.weaponBlocked('A', at(w, 'T'))).toBeNull()
    expect(w.weaponBlocked('A', { x: 460, y: 150, unit: null, object: null })).toBe('range')
    expect(w.weaponBlocked('A', { x: 440, y: 150, unit: null, object: null })).toBeNull()

    const wall = worldOn([gunner(150), soldier('S', 450)], (c) => (c === 3 ? null : {}))
    drawn(wall)
    expect(wall.weaponBlocked('A', at(wall, 'S'))).toBe('line')
    // What it says is what the shot does.
    tap(wall, at(wall, 'S'))
    wall.step()
    expect(wall.lastShot).toMatchObject({ outcome: 'line' })
  })

  it('at the ground, raises the dust there and hurts nobody on the line', () => {
    const w = world([gunner(150), soldier('S', 250)])
    const a = w.unit('A')!
    drawn(w)
    tap(w, { x: 350, y: 150, unit: null, object: null })
    w.step()
    expect(w.takeSounds()).toEqual([{ ...PISTOL_SOUND, at: [a.x, a.y] }])
    expect(w.flashes.map((f) => [f.anim, f.sequence, f.x, f.y, f.z])).toEqual([
      ['DISPARO', 'DISPAROPISTOLA', 150, 150, 0],
      ['DISPFALL', 'ANDAR', 350, 150, 0],
    ])
    expect(w.unit('S')!.energy?.current).toBe(100)
    expect(w.lastShot).toMatchObject({ target: null, outcome: 'miss' })
    // The dust plays its 8 ticks.
    run(w, 4)
    expect(w.flashes.map((f) => f.anim)).toEqual(['DISPFALL'])
    run(w, 4)
    expect(w.flashes).toEqual([])
  })

  it('at a fellow commando hurts him, and he says SD', () => {
    const w = world([gunner(150), marine(350, 150, 'B', MARINE)])
    const b = w.unit('B')!
    const energy = b.energy!.current
    drawn(w)
    tap(w, at(w, 'B'))
    w.step()
    expect(b.energy?.current).toBe(energy - PISTOL.POWER)
    expect(w.takeSaid()).toEqual([{ unit: 'B', line: 'SD' }])
  })

  it('at a body or at one with no acMuerte (the boat), it is the ground there; a barrel shot explodes', () => {
    const w = world(
      [gunner(150), soldier('S', 350), soldier('N', 150, 250, { death: undefined })],
      [barrel('BARRIL1', 150, 50)],
    )
    const s = w.unit('S')!
    w.impact(s, { type: 1, power: 0, from: null })
    until(w, () => s.death?.phase === 'body')
    drawn(w)
    tap(w, at(w, 'S'))
    w.step()
    expect(w.takeSounds()).toEqual([expect.objectContaining({ effect: 'PIPA' })])
    expect(w.lastShot).toMatchObject({ target: null, outcome: 'miss' })
    run(w, 3)
    tap(w, at(w, 'N'))
    run(w, 5)
    expect(w.unit('N')!.energy).toBeNull()
    expect(w.lastShot).toMatchObject({ target: null, outcome: 'miss' })
    tap(w, { x: 150, y: 50, unit: null, object: 'BARRIL1' })
    run(w, 5)
    expect(w.lastShot).toMatchObject({ target: 'BARRIL1', outcome: 'hit' })
    expect(w.object('BARRIL1')!.exploded).toBe(true)
  })

  it('is put away by its verb touched again, or by another verb, saying NM; dying, with nothing said', () => {
    const again = world([gunner(150)])
    const a = again.unit('A')!
    drawn(again)
    pistol(again)
    again.step()
    expect(a.verb).toMatchObject({ verb: 'PISTOLA', phase: 'end', state: GUN_STATE.none })
    expect(a.pose).toBeNull()
    expect(a.kit!.running).toBeNull()
    expect(a.arbiter?.owner).toBeNull()
    expect(lines(again)).toEqual(['NM'])

    const other = world([gunner(150)])
    drawn(other)
    other.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    other.step()
    const b = other.unit('A')!
    expect(b.verb?.verb).toBe('AGACHARSE')
    expect(b.crouched).toBe(true)
    expect(b.pose).toBeNull()
    expect(lines(other)).toEqual(['NM'])

    const dies = world([gunner(150)])
    drawn(dies)
    const c = dies.unit('A')!
    dies.impact(c, { type: 1, power: 0, from: null })
    dies.step()
    expect(c.verb?.phase).toBe('end')
    expect(c.kit!.running).toBeNull()
    expect(c.pose?.name).toMatch(/^MUERTE/)
    expect(lines(dies)).toEqual([])
  })

  it('crouched, gets up at once to draw it, and stays standing once it is put away', () => {
    const w = world([gunner(150), soldier('S', 350)])
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    run(w, 20)
    expect(a.crouched).toBe(true)
    pistol(w)
    w.step()
    expect(a.crouched).toBe(false)
    expect(a.transition).toBeNull()
    expect(a.sequence).toBe('DESENFUNDAPISTOLA')
    expect(a.kit!.verbs.find((v) => v.id === 'AGACHARSE')!.available).toBe(true)
    run(w, 7)
    expect(a.sequence).toBe('APUNTAPISTOLA')
    tap(w, at(w, 'S'))
    w.step()
    expect(w.unit('S')!.energy?.current).toBe(60)
    pistol(w)
    run(w, 2)
    expect(a.crouched).toBe(false)
    expect(a.sequence).toBe('REPOSO')
  })

  it('is deterministic: the same orders give the same world', () => {
    const play = () => {
      const w = world([gunner(450), soldier('S', 650), soldier('T', 250)])
      drawn(w)
      for (let i = 0; i < 6; i++) {
        tap(w, at(w, i % 2 ? 'S' : 'T'))
        run(w, 3)
      }
      return JSON.stringify([w.units.map((u) => [u.angle, u.energy, u.death]), w.lastShot])
    }
    expect(play()).toBe(play())
  })
})
