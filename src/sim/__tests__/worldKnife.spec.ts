import { describe, expect, it } from 'vitest'

import { inReach } from '../objects'
import { KNIFE_SOUND } from '../sound'
import { KNIFE, type Unit, type World } from '../world'
import { aim, beret, lines, marine, run, soldier, until, world } from './fixtures'

const facing = (u: Unit, t: Unit) =>
  ((((Math.atan2(t.y - u.y, t.x - u.x) * 180) / Math.PI) % 360) + 360) % 360

/** Steps until `id`'s knife is stabbing (state 5): the tick it turned and drew. */
const toStab = (w: World, id: string) => until(w, () => w.unit(id)!.verb?.state === KNIFE.stab)

describe('the knife', () => {
  it('goes for a soldier standing 50 away, turns at once, strikes on the 6th tick and is over on the 14th', () => {
    const w = world([beret(120), soldier('S', 170)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    aim(w, 'A', 'CUCHILLO', 'S')
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.verb).toMatchObject({
      verb: 'CUCHILLO',
      state: KNIFE.chase,
      phase: 'act',
      stub: false,
    })
    expect(a.path.length).toBeGreaterThan(0)
    toStab(w, 'A')
    expect(inReach(a, s)).toBe(true)
    expect(a.angle).toBeCloseTo(facing(a, s), 6)
    expect(a.path).toEqual([])
    expect(a.pose).toEqual({ name: 'SACACUCHILLO', speed: 1 })
    run(w, 5)
    expect(s.death).toBeNull()
    expect(w.takeSounds()).toEqual([])
    // Where the soldier is when it is struck, before the physics of the tick (the beret, come to
    // rest against him, still pushes him a little: both stand, both answer the contact).
    const at = [s.x, s.y]
    w.step()
    // The blow: MSGA_IMPACTO of type 7 and 120 on 100 of energy.
    expect(s.death).toMatchObject({ phase: 'dying' })
    expect(s.energy).toEqual({ current: 0, max: 100 })
    expect(w.takeSounds()).toEqual([{ ...KNIFE_SOUND, at }])
    // It falls on the next tick.
    w.step()
    expect(s.death?.phase).toBe('falling')
    run(w, 6)
    expect(a.verb?.phase).toBe('act')
    w.step()
    expect(a.verb).toMatchObject({
      verb: 'CUCHILLO',
      phase: 'end',
      result: 'done',
      state: KNIFE.idle,
    })
    expect(a.pose).toBeNull()
    expect(a.kit!.running).toBeNull()
    expect(a.arbiter?.owner).toBeNull()
    expect(lines(w)).toEqual([])
  })

  it('chases a soldier on the move and catches him, asking for a route only when he changes sector', () => {
    const w = world([beret(150), soldier('S', 450)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'S', x: 950, y: 150, run: false, speed: 1 })
    w.step()
    aim(w, 'A', 'CUCHILLO', 'S')
    let sectors = a.route?.sectors
    let soldierSector = s.sector
    let routes = 0
    let changes = 0
    // The sector each new route went to, and the soldier's then.
    const ends: [number | undefined, number][] = []
    const ticks = until(w, () => {
      if (a.route && a.route.sectors !== sectors) {
        routes++
        ends.push([a.route.sectors[a.route.sectors.length - 1], s.sector])
      }
      if (s.sector !== soldierSector) changes++
      sectors = a.route?.sectors
      soldierSector = s.sector
      return a.verb?.state === KNIFE.stab
    })
    expect(ticks).toBeLessThan(400)
    expect(routes).toBeGreaterThan(0)
    expect(routes).toBeLessThanOrEqual(changes + 1)
    // A new route only once the soldier has left the sector the last one went to.
    expect(ends.filter(([end, at]) => end !== at)).toEqual([])
    run(w, 6)
    expect(s.death).not.toBeNull()
  })

  it('cancelled by another verb before the 6th tick strikes no blow; after it, the soldier is dead', () => {
    const before = world([beret(120), soldier('S', 170)])
    aim(before, 'A', 'CUCHILLO', 'S')
    toStab(before, 'A')
    run(before, 4)
    before.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    run(before, 20)
    const a = before.unit('A')!
    expect(a.verb?.verb).toBe('AGACHARSE')
    expect(a.crouched).toBe(true)
    expect(before.unit('S')!.death).toBeNull()

    const after = world([beret(120), soldier('S', 170)])
    aim(after, 'A', 'CUCHILLO', 'S')
    toStab(after, 'A')
    run(after, 7)
    after.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    run(after, 20)
    expect(after.unit('S')!.death).not.toBeNull()
  })

  it('is over with no blow when the soldier is already dying', () => {
    const w = world([beret(120), soldier('S', 470)])
    const a = w.unit('A')!
    const s = w.unit('S')!
    aim(w, 'A', 'CUCHILLO', 'S')
    run(w, 3)
    w.takeSaid()
    w.impact(s, { type: 1, power: 0, from: null })
    w.step()
    expect(a.verb).toMatchObject({ verb: 'CUCHILLO', phase: 'end', result: 'done' })
    expect(a.path).toEqual([])
    expect(lines(w)).toEqual([])
    // On a soldier dying from the start, it is a walk.
    aim(w, 'A', 'CUCHILLO', 'S')
    w.step()
    expect(a.verb).toMatchObject({ verb: 'CUCHILLO', phase: 'end' })
    expect(a.path.length).toBeGreaterThan(0)
  })

  it('on no soldier is a walk to the point, and is over', () => {
    const w = world([beret(150), marine(650)])
    const a = w.unit('A')!
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'CUCHILLO',
      target: { x: 450, y: 150, unit: null, object: null },
    })
    w.step()
    expect(a.verb).toMatchObject({ verb: 'CUCHILLO', phase: 'end', result: 'done' })
    expect(lines(w)).toEqual(['MV'])
    expect(a.destination).toEqual([450, 150])
    // Not on a commando either.
    w.command({
      type: 'verb',
      unit: 'A',
      verb: 'CUCHILLO',
      target: { x: 650, y: 150, unit: 'B', object: null },
    })
    run(w, 300)
    expect(w.unit('B')!.death).toBeNull()
  })

  it('a tap on the map while it goes for him makes it walk there instead; stabbing, it is ignored', () => {
    const w = world([beret(120), soldier('S', 470)])
    const a = w.unit('A')!
    aim(w, 'A', 'CUCHILLO', 'S')
    run(w, 3)
    w.command({ type: 'moveTo', unit: 'A', x: 150, y: 250, run: false })
    w.step()
    expect(a.verb).toMatchObject({ verb: 'CUCHILLO', phase: 'end' })
    expect(a.destination).toEqual([150, 250])

    const w2 = world([beret(120), soldier('S', 170)])
    aim(w2, 'A', 'CUCHILLO', 'S')
    toStab(w2, 'A')
    w2.command({ type: 'moveTo', unit: 'A', x: 150, y: 250, run: false })
    run(w2, 14)
    expect(w2.unit('A')!.path).toEqual([])
    expect(w2.unit('S')!.death).not.toBeNull()
  })

  it('the marine stabs too', () => {
    const w = world([marine(120), soldier('S', 170)])
    const b = w.unit('B')!
    aim(w, 'B', 'CUCHILLO', 'S')
    toStab(w, 'B')
    expect(b.pose).toEqual({ name: 'SACACUCHILLO', speed: 1 })
    run(w, 6)
    expect(w.unit('S')!.death).not.toBeNull()
  })
})
