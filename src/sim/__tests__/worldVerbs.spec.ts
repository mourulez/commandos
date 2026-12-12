import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { verbStack, type KitInput } from '../verbs'
import { World, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** The commando's sequences, as in COMANDO.ANM: getting down takes 6 ticks. */
const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  ARRASTRARSE: { ...seq('ARRASTRARSE', 8, 30, 0), directions: 16 },
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  AGACHARSE: { ...seq('AGACHARSE', 3, 0, 6, false), directions: 16 },
}

const KIT: KitInput = {
  items: ['PISTOLA', 'CUCHILLO', 'MANO', 'ALICATE'].map((v) => ({
    token: `IT_${v}`,
    available: true,
  })),
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auAcuchillar', charisma: 200 },
  ],
  weapons: ['PISTOLA'],
}

function world(kit: KitInput | null = KIT) {
  const cells = Array.from({ length: 10 }, (_, c) => ({ c, r: 0, typeId: 0 }))
  const mesh = buildNavMesh(gridSec(cells, 10, 1))
  const unit = (id: string, x: number): UnitInit => ({
    id,
    anim: 'COMANDO',
    x,
    y: 50,
    angle: 0,
    sequences: SEQUENCES,
    leavesFootprints: false,
    kit,
  })
  return new World(mesh, [unit('A', 50), unit('B', 150)])
}

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const postureOf = (w: World, id: string) => verbStack([w.unit(id)!.kit!])[0]!.id

describe('verbs in the world', () => {
  it('the posture verb gets down, and its slot changes when the transition is over', () => {
    const w = world()
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    const a = w.unit('A')!
    expect(a.crouched).toBe(true)
    expect(a.transition).not.toBeNull()
    expect(a.verb?.phase).toBe('act')
    expect(postureOf(w, 'A')).toBe('AGACHARSE')
    run(w, 10)
    expect(a.transition).toBeNull()
    expect(a.verb).toMatchObject({ verb: 'AGACHARSE', phase: 'end', result: 'done', stub: false })
    expect(postureOf(w, 'A')).toBe('LEVANTARSE')
    expect(a.arbiter?.owner).toBeNull()

    w.command({ type: 'verb', unit: 'A', verb: 'LEVANTARSE' })
    run(w, 10)
    expect(a.crouched).toBe(false)
    expect(postureOf(w, 'A')).toBe('AGACHARSE')
  })

  it('a verb that does not show does nothing: standing up while standing', () => {
    const w = world()
    w.command({ type: 'verb', unit: 'A', verb: 'LEVANTARSE' })
    w.step()
    expect(w.unit('A')!.verb).toBeNull()
  })

  it('every other verb is a stub that ends in the tick it starts, with no effect', () => {
    const w = world()
    run(w, 3)
    const target = { x: 300, y: 50, unit: 'B' }
    w.command({ type: 'verb', unit: 'A', verb: 'ALICATE', target })
    w.step()
    const a = w.unit('A')!
    expect(a.verb).toEqual({
      verb: 'ALICATE',
      target,
      tick: 3,
      phase: 'end',
      result: 'done',
      stub: true,
      state: 0,
      ticks: 0,
      object: null,
      unit: null,
      angle: 0,
      weapon: null,
    })
    expect(a.arbiter?.owner).toBeNull()
    expect([a.x, a.y]).toEqual([50, 50])
  })

  it('a stub does not stop a walk: the walking order has the motor back', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'A', x: 400, y: 50, run: false })
    w.step()
    const a = w.unit('A')!
    expect(a.arbiter?.owner?.name).toBe('auGoto')
    w.command({ type: 'verb', unit: 'A', verb: 'ALICATE', target: { x: 0, y: 0, unit: null } })
    w.step()
    expect(a.arbiter?.owner?.name).toBe('auGoto')
    run(w, 400)
    expect(a.path).toEqual([])
    expect(a.arbiter?.owner).toBeNull()
  })

  it('with several selected, the posture is for all of them', () => {
    const w = world()
    for (const unit of ['A', 'B']) w.command({ type: 'verb', unit, verb: 'AGACHARSE' })
    run(w, 10)
    expect(w.unit('A')!.crouched).toBe(true)
    expect(w.unit('B')!.crouched).toBe(true)
    expect(postureOf(w, 'B')).toBe('LEVANTARSE')
  })

  it('a character with no kit takes no verbs', () => {
    const w = world(null)
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    w.step()
    expect(w.unit('A')!.crouched).toBe(false)
    expect(w.unit('A')!.kit).toBeNull()
  })

  it('the same verb orders give the same state', () => {
    const play = () => {
      const w = world()
      w.command({ type: 'moveTo', unit: 'A', x: 600, y: 50, run: true })
      run(w, 5)
      w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
      w.command({ type: 'verb', unit: 'B', verb: 'MANO', target: { x: 10, y: 20, unit: null } })
      run(w, 30)
      w.command({ type: 'verb', unit: 'A', verb: 'LEVANTARSE' })
      run(w, 30)
      return JSON.stringify(
        w.units.map((u) => [u.x, u.y, u.angle, u.crouched, u.sequence, u.frame, u.verb, u.kit]),
      )
    }
    expect(play()).toBe(play())
  })
})
