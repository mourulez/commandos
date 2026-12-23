import { describe, expect, it } from 'vitest'

import type { EntityRoute } from '@/formats/entities'

import { USE_BODY } from '../objects'
import { banpe2Calm, SMOKE_SEQUENCE, SoldierBrains } from '../soldiers'
import { KNIFE_SOUND, WOUND_SOUND } from '../sound'
import { squadBehaviours } from '../squad'
import { BLOOD, type Behaviour } from '../world'
import { ALEMAN2, beret, lines, run, soldier, until, world } from './fixtures'

const VISION = { range: 300, aperture: 60, head: 0, height: 40, turn: 5, eyes: 29 }

/** A behaviour that only counts its ticks. */
function counter() {
  const counted = { ticks: 0 }
  const behaviour: Behaviour = {
    tick() {
      counted.ticks++
    },
  }
  return { counted, behaviour }
}

describe('death (acMuerte)', () => {
  it('a knife of 120 on 100: dying, falling for MUERTE<n>, dead and a body; CUCH where it is', () => {
    const { counted, behaviour } = counter()
    const w = world([soldier('S', 450, 150, { behaviour, vision: VISION })])
    const s = w.unit('S')!
    expect(s.energy).toEqual({ current: 100, max: 100 })
    run(w, 3)
    w.impact(s, { type: 7, power: 120, from: 'A' })
    expect(s.death).toEqual({ phase: 'dying', ticks: 0, sequence: '', at: [450, 150, 0] })
    expect(s.energy?.current).toBe(0)
    expect(w.takeSounds()).toEqual([{ ...KNIFE_SOUND, at: [450, 150] }])
    w.step()
    expect(s.death?.phase).toBe('falling')
    expect(s.death?.sequence).toMatch(/^MUERTE[12]$/)
    expect(s.pose).toEqual({ name: s.death!.sequence, speed: 1 })
    // What drove it, its vision and its marks stop.
    expect(counted.ticks).toBe(3)
    expect(s.vision).toBeNull()
    expect(s.footprints).toBeNull()
    run(w, 13)
    expect(s.death?.phase).toBe('falling')
    w.step()
    expect(s.death?.phase).toBe('dead')
    expect(w.bloodPools).toEqual([])
    w.step()
    expect(s.death?.phase).toBe('body')
    expect(s.masks.use & USE_BODY).toBe(USE_BODY)
    expect(w.bloodPools).toEqual([
      { id: 'S:blood', x: 450, y: 150, z: 0, sequence: BLOOD.sequence, tick: w.tick - 1 },
    ])
    // It stays on the last frame of MUERTE<n>.
    run(w, 30)
    expect(s.sequence).toBe(s.death!.sequence)
    expect(s.frame).toBe(ALEMAN2[s.death!.sequence]!.frames - 1)
    expect(counted.ticks).toBe(3)
  })

  it('a smoker stops smoking and no order moves the dead', () => {
    const w = world([soldier('S', 450, 150, { behaviour: banpe2Calm(new SoldierBrains()) })])
    const s = w.unit('S')!
    s.ambient = SMOKE_SEQUENCE
    w.impact(s, { type: 1, power: 0, from: null })
    w.step()
    expect(s.ambient).toBeNull()
    w.command({ type: 'moveTo', unit: 'S', x: 850, y: 150, run: false })
    run(w, 20)
    expect(s.path).toEqual([])
    expect([s.x, s.y]).toEqual([450, 150])
  })

  it('less power than its energy: hurt, HERIDO1 and HERI, and sound again once it has played', () => {
    const w = world([soldier('S', 450)])
    const s = w.unit('S')!
    w.impact(s, { type: 7, power: 30, from: 'A' })
    expect(s.death).toBeNull()
    expect(s.energy?.current).toBe(70)
    expect(s.pose).toEqual({ name: 'HERIDO1', speed: 1 })
    expect(s.hurt).toBe(5)
    expect(w.takeSounds()).toEqual([{ ...WOUND_SOUND, at: [450, 150] }])
    run(w, 4)
    expect(s.pose).not.toBeNull()
    w.step()
    expect(s.hurt).toBe(0)
    expect(s.pose).toBeNull()
    // A commando hurt says SD.
    const c = world([beret(150)])
    const a = c.unit('A')!
    const energy = a.energy!.current
    c.impact(a, { type: 7, power: 10, from: null })
    expect(a.energy?.current).toBe(energy - 10)
    expect(lines(c)).toEqual(['SD'])
    c.impact(a, { type: 7, power: 1000, from: null })
    expect(lines(c)).toEqual(['DI'])
  })

  it('types 1 and 0xe kill whatever the power, and nothing sounds', () => {
    for (const type of [1, 0xe]) {
      const w = world([soldier('S', 450)])
      const s = w.unit('S')!
      w.impact(s, { type, power: 0, from: null })
      expect(s.death?.phase).toBe('dying')
      expect(w.takeSounds()).toEqual([])
    }
  })

  it('only those with acMuerte die, and only once', () => {
    const w = world([soldier('S', 450), soldier('V', 650, 150, { death: null })])
    const s = w.unit('S')!
    const v = w.unit('V')!
    expect(v.energy).toBeNull()
    w.impact(v, { type: 1, power: 0, from: null })
    expect(v.death).toBeNull()
    w.impact(s, { type: 1, power: 0, from: null })
    run(w, 3)
    w.impact(s, { type: 7, power: 120, from: null })
    expect(s.death?.phase).toBe('falling')
    expect(w.takeSounds()).toEqual([])
  })

  it('falls with MUERTE1 or MUERTE2 by its name and the tick; MUERTE1 without a MUERTE2', () => {
    const fell = (tick: number, sequences = ALEMAN2) => {
      const w = world([soldier('S', 450, 150, { sequences })])
      run(w, tick)
      w.impact(w.unit('S')!, { type: 1, power: 0, from: null })
      w.step()
      return w.unit('S')!.death!.sequence
    }
    // 'S' is 83: odd plus the tick it falls in.
    expect(fell(0)).toBe('MUERTE2')
    expect(fell(1)).toBe('MUERTE1')
    const { MUERTE2: _, ...one } = ALEMAN2
    expect(fell(0, one)).toBe('MUERTE1')
    expect(fell(1, one)).toBe('MUERTE1')
  })

  it('leaves no pool of blood on water', () => {
    const w = world([soldier('S', 450)], [], (c) => (c === 4 ? 1 : 0))
    w.impact(w.unit('S')!, { type: 1, power: 0, from: null })
    until(w, () => w.unit('S')!.death?.phase === 'body')
    expect(w.bloodPools).toEqual([])
  })

  it('a body is walked through: it no longer bumps anyone', () => {
    // A soldier of a priority above 1 is gone round while he stands; dead, he is not.
    const walk = (dead: boolean) => {
      const w = world([beret(150), soldier('S', 450, 150, { priority: 2 })])
      const s = w.unit('S')!
      if (dead) {
        w.impact(s, { type: 1, power: 0, from: null })
        until(w, () => s.death?.phase === 'body')
      }
      const a = w.unit('A')!
      w.command({ type: 'moveTo', unit: 'A', x: 750, y: 150, run: false })
      w.step()
      let nearest = Infinity
      until(w, () => {
        nearest = Math.min(nearest, Math.hypot(a.x - s.x, a.y - s.y))
        return a.path.length === 0
      })
      return nearest
    }
    expect(walk(false)).toBeGreaterThan(15)
    expect(walk(true)).toBeLessThan(2)
  })
})

describe('death in a patrol', () => {
  const route: EntityRoute = {
    name: 'R',
    type: 'PINGPONG',
    speed: 1.5,
    points: [
      { position: [150, 150, 0], wait: 0, angle: 0, speed: 1.5 },
      { position: [850, 150, 0], wait: 0, angle: 0, speed: 1.5 },
    ],
  }
  const patrol = () => {
    const behaviours = squadBehaviours(['C', 'S1', 'S2'], route, {
      columns: 1,
      formX: 30,
      formY: 30,
    })
    return world([
      soldier('C', 150, 150, { behaviour: behaviours[0], angle: 0 }),
      soldier('S1', 120, 150, { behaviour: behaviours[1], angle: 0 }),
      soldier('S2', 90, 150, { behaviour: behaviours[2], angle: 0 }),
    ])
  }

  it('a soldier that dies is left behind: the one behind him closes up and the corporal walks on', () => {
    const w = patrol()
    run(w, 100)
    const c = w.unit('C')!
    const s1 = w.unit('S1')!
    const s2 = w.unit('S2')!
    w.impact(s1, { type: 1, power: 0, from: null })
    const at = c.x
    run(w, 100)
    expect(c.x).toBeGreaterThan(at + 100)
    // In file behind the corporal now, not behind the body.
    expect(Math.hypot(s2.x - c.x, s2.y - c.y)).toBeLessThan(40)
    expect(Math.hypot(s2.x - s1.x, s2.y - s1.y)).toBeGreaterThan(100)
  })

  it('the corporal dead, the first soldier goes on with the route and the other follows it', () => {
    const w = patrol()
    run(w, 100)
    const c = w.unit('C')!
    const s1 = w.unit('S1')!
    const s2 = w.unit('S2')!
    w.impact(c, { type: 1, power: 0, from: null })
    run(w, 100)
    expect(s1.behaviour!.squad!.corporal).toBe('S1')
    expect(s1.x).toBeGreaterThan(c.x + 80)
    expect(Math.hypot(s2.x - s1.x, s2.y - s1.y)).toBeLessThan(40)
    expect(s2.behaviour!.squad!.soldiers.get('S2')!.walk.follow!.ref).toBe('S1')
  })
})
