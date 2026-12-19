import { describe, expect, it } from 'vitest'

import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { BARREL, GRAPPLE, World, type Unit } from '../world'
import { aim, barrel, beret, lines, marine, run, soldier, until, world } from './fixtures'

/** Kills `id` and waits for it to be a body. */
function kill(w: World, id: string) {
  const s = w.unit(id)!
  w.impact(s, { type: 1, power: 0, from: null })
  until(w, () => s.death?.phase === 'body')
}

/** The beret at 150 has taken the body of S (at 200) with the hand and carries it. */
function carrying(objects = [barrel('BARRIL1', 400, 250)]) {
  const w = world([beret(150), soldier('S', 200), marine(650)], objects)
  kill(w, 'S')
  const a = w.unit('A')!
  aim(w, 'A', 'MANO', 'S')
  until(w, () => a.grapple!.state === GRAPPLE.carrying)
  w.takeSaid()
  return w
}

describe('the bodies (AuGarfio)', () => {
  it('the hand on a body: walks to it, NM, takes it (out of the world) and carries it, LLEVARMUERTO', () => {
    const w = world([beret(150), soldier('S', 450)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    kill(w, 'S')
    aim(w, 'A', 'MANO', 'S')
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.verb).toMatchObject({ verb: 'MANO', phase: 'act', stub: false, unit: 'S' })
    until(w, () => a.verb?.phase === 'end')
    expect(lines(w)).toEqual(['NM'])
    expect(a.grapple).toEqual({ state: GRAPPLE.take, body: 'S' })
    w.step()
    expect(a.grapple).toEqual({ state: GRAPPLE.carrying, body: 'S' })
    expect(s.holder).toBe('A')
    expect(a.pose).toEqual({ name: 'LLEVARMUERTO', speed: 1 })
    expect(a.kit!.running).toBeNull()
  })

  it('a tap on the map walks it there with the body, never running, the body with it', () => {
    const w = carrying()
    const a = w.unit('A')!
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'A', x: 450, y: 250, run: true })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.running).toBe(false)
    until(w, () => a.path.length === 0)
    expect([s.x, s.y, s.angle]).toEqual([a.x, a.y, a.angle])
    // Reached within 1; the simulator carries it a little on before it comes to rest.
    run(w, 10)
    expect(Math.hypot(a.x - 450, a.y - 250)).toBeLessThan(3)
    expect([s.x, s.y, s.angle]).toEqual([a.x, a.y, a.angle])
    expect(a.sequence).toBe('LLEVARMUERTO')
  })

  it('another verb puts it down in the first of the 8 absolute directions where it fits, NM, and the verb starts', () => {
    // Facing west against the map's edge: 0° (east) fits first, whatever it faces.
    const w = world([beret(30), soldier('S', 80), marine(650)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    kill(w, 'S')
    aim(w, 'A', 'MANO', 'S')
    until(w, () => a.grapple!.state === GRAPPLE.carrying)
    // Come to rest (its simulator carries it on a few ticks after it took the body).
    run(w, 10)
    a.angle = a.heading = 180
    w.takeSaid()
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(s.holder).toBeNull()
    expect([s.x, s.y]).toEqual([a.x + 21, a.y])
    expect(a.grapple).toEqual({ state: GRAPPLE.idle, body: null })
    expect(a.crouched).toBe(true)
  })

  it('with nowhere to put it, it says IM, keeps it, and the new order is dropped', () => {
    // One cell of 40: the body, 21 from the beret, touches a wall everywhere.
    const mesh = buildNavMesh(gridSec([{ c: 0, r: 0 }], 1, 1, 40))
    const w = new World(mesh, [beret(20, 20), soldier('S', 20, 20)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    kill(w, 'S')
    aim(w, 'A', 'MANO', 'S')
    until(w, () => a.grapple!.state === GRAPPLE.carrying)
    // The two started on the same spot and pushed each other round the cell: back to its centre.
    run(w, 10)
    a.x = a.y = 20
    a.sim.vx = a.sim.vy = 0
    w.takeSaid()
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    expect(lines(w)).toEqual(['IM'])
    expect(s.holder).toBe('A')
    expect(a.crouched).toBe(false)
  })

  it('a commando without AuGarfio: the hand on a body says NM and does nothing', () => {
    const w = world([marine(150), soldier('S', 450)])
    const b = w.unit('B')!
    kill(w, 'S')
    aim(w, 'B', 'MANO', 'S')
    until(w, () => b.verb?.phase === 'end')
    expect(lines(w)).toEqual(['MV', 'NM'])
    run(w, 3)
    expect(w.unit('S')!.holder).toBeNull()
  })

  it('the hand on a soldier alive is a stub', () => {
    const w = world([beret(150), soldier('S', 450)])
    aim(w, 'A', 'MANO', 'S')
    w.step()
    expect(w.unit('A')!.verb).toMatchObject({ verb: 'MANO', stub: true, phase: 'end' })
  })

  it('lifting a barrel while it carries a body puts the body down first', () => {
    const w = carrying()
    const a = w.unit('A')!
    const s = w.unit('S')!
    const o = w.object('BARRIL1')!
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'MANO',
      target: { x: o.x, y: o.y, unit: null, object: o.id },
    })
    w.step()
    expect(s.holder).toBeNull()
    expect(a.grapple!.state).toBe(GRAPPLE.idle)
    until(w, () => a.barrel!.state === BARREL.carrying)
    expect(o.holder).toBe('A')
  })

  it('a carried body is out of everyone else’s reach: the knife, the hand, the blast', () => {
    const w = carrying()
    const s: Unit = w.unit('S')!
    w.impact(s, { type: 1, power: 0, from: null })
    expect(s.death?.phase).toBe('body')
    aim(w, 'B', 'MANO', 'S')
    w.step()
    expect(w.unit('B')!.verb).toMatchObject({ stub: true })
  })
})
