import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { TRAP, type ObjectInit } from '../objects'
import { TRAP_SOUND } from '../sound'
import { verbCount, verbStack, type KitInput } from '../verbs'
import { World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** ARTIFIC.ANM, as far as the trap goes: PONEBOMBA, once, 4 frames in 14 ticks. */
const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  PONEBOMBA: seq('PONEBOMBA', 4, 0, 14, false),
}

/** CEPO.ANM: PILLAR, once, 3 frames in 4 ticks. */
const TRAP_SEQUENCES: Record<string, SequenceInfo> = {
  PILLAR: { ...seq('PILLAR', 3, 0, 4, false), directions: 1 },
}

/** The sapper of MAPA0001, as far as the trap goes. */
const SAPPER: KitInput = {
  items: [
    { token: 'IT_PISTOLA', available: true },
    { token: 'IT_MANO', available: true },
    { token: 'IT_CEPO', available: true },
  ],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'AuManejacepo', charisma: 200 },
  ],
  handles: ['CEPO'],
  trap: 'CEPO',
  carried: [{ token: 'CEPO1', macro: 'CEPO' }],
}

/** Another commando: a hand, and no AuManejaCepo. */
const MARINE: KitInput = {
  items: [{ token: 'IT_MANO', available: true }],
  actions: [
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
  ],
}

const TRAP_INIT: ObjectInit = {
  id: 'CEPO1',
  kind: 'trap',
  macro: 'CEPO',
  actions: ['acCepo'],
  anim: 'CEPO',
  sequences: TRAP_SEQUENCES,
  holder: 'A',
}

const unit = (id: string, x: number, y: number, kit: KitInput | null): UnitInit => ({
  id,
  anim: 'ARTIFIC',
  x,
  y,
  angle: 0,
  sequences: SEQUENCES,
  leavesFootprints: false,
  kit,
  // The soldier dies; the commandos are left out of it.
  death: kit ? null : { charisma: 999 },
})

/**
 * Ten cells of 100 × 100 by three rows, all ground; the sapper at (x, 150) facing east, a marine
 * (B) and a soldier (S) out of the way, at the bottom.
 */
function world(x = 150) {
  const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
  const mesh = buildNavMesh(gridSec(cells, 10, 3))
  return new World(
    mesh,
    [unit('A', x, 150, SAPPER), unit('B', 650, 250, MARINE), unit('S', 850, 250, null)],
    { objects: [TRAP_INIT] },
  )
}

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const lines = (w: World) => w.takeSaid().map((s) => s.line)
const stack = (u: Unit) => verbStack([u.kit!]).map((e) => e.id)

/** Drops the trap straight ahead and lets the action end: 16 ticks. */
function dropped(w = world()) {
  w.command({ type: 'verb', unit: 'A', verb: 'CEPO' })
  run(w, 16)
  w.takeSaid()
  w.takeSounds()
  return w
}

/** Touches the trap with the hand: the sapper picks it up. */
function pickUp(w: World) {
  const o = w.object('CEPO1')!
  w.command({
    type: 'verb',
    unit: 'A',
    verb: 'MANO',
    target: { x: o.x, y: o.y, unit: null, object: o.id },
  })
}

/** Sends `id` walking along y = 150, over the trap, to the west end; the sapper out of the way. */
function walkThrough(w: World, id: string) {
  const u = w.unit(id)!
  w.command({ type: 'moveTo', unit: id, x: u.x, y: 150, run: false })
  run(w, 200)
  w.command({ type: 'moveTo', unit: 'A', x: 50, y: 50, run: false })
  w.command({ type: 'moveTo', unit: id, x: 50, y: 150, run: false })
  w.step()
  for (let t = 0; t < 600 && u.path.length > 0; t++) w.step()
}

describe('the trap', () => {
  it('starts in the sapper container, its verb counting one', () => {
    const w = world()
    const a = w.unit('A')!
    expect(a.trap).toEqual({ token: 'CEPO' })
    expect(w.object('CEPO1')).toMatchObject({ holder: 'A', shown: false, sequence: 'PILLAR' })
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'CEPO'])
    expect(verbCount(a.kit!, 'CEPO')).toBe(1)
  })

  it('is put down ahead and shown once PONEBOMBA has played; then its verb is gone', () => {
    const w = world()
    const a = w.unit('A')!
    const trap = w.object('CEPO1')!
    w.command({ type: 'verb', unit: 'A', verb: 'CEPO' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(trap).toMatchObject({ holder: null, shown: false, x: 171, y: 150, state: TRAP.armed })
    expect(a.verb).toMatchObject({ verb: 'CEPO', phase: 'act', state: 5, ticks: 4 })
    // Its container no longer holds it: the verb is not allowed, and it is the only one running.
    expect(stack(a)).toEqual([])
    w.step()
    expect(a.verb).toMatchObject({ state: 6 })
    expect(a.pose).toEqual({ name: 'PONEBOMBA', speed: 1 })
    run(w, 13)
    expect(trap.shown).toBe(false)
    w.step()
    expect(trap).toMatchObject({ shown: true, frame: 0, playback: 0 })
    expect(a.verb).toMatchObject({ verb: 'CEPO', phase: 'end', result: 'done' })
    expect(a.pose).toBeNull()
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO'])
    expect(verbCount(a.kit!, 'CEPO')).toBe(0)
  })

  it('waits 4 ticks at most for the commando to face it', () => {
    // Against the east edge: it goes at 67.5°, and the commando is kept from turning.
    const w = world(980)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'CEPO' })
    w.step()
    expect(a.verb).toMatchObject({ state: 5, angle: 67.5 })
    for (let t = 0; t < 3; t++) {
      a.turnTo = null
      w.step()
      expect(a.verb).toMatchObject({ state: 5 })
    }
    a.turnTo = null
    w.step()
    expect(a.verb).toMatchObject({ state: 6 })
    expect(a.angle).toBe(0)
  })

  it('is picked up with the hand: back in the container, and its verb back', () => {
    const w = dropped()
    const a = w.unit('A')!
    const trap = w.object('CEPO1')!
    pickUp(w)
    run(w, 2)
    // The hand's NM, and AuManejaCepo's on MSG_SOY_UN_CEPO.
    expect(lines(w)).toEqual(['NM', 'NM'])
    expect(a.verb).toMatchObject({ verb: 'CEPO', state: 3 })
    expect(a.pose).toEqual({ name: 'PONEBOMBA', speed: -1 })
    w.step()
    expect(trap).toMatchObject({ holder: 'A', shown: false })
    expect(stack(a)).toContain('CEPO')
    run(w, 14)
    expect(a.verb).toMatchObject({ verb: 'CEPO', phase: 'end' })
    expect(a.pose).toBeNull()
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'CEPO'])
    expect(verbCount(a.kit!, 'CEPO')).toBe(1)
  })

  it('is not sprung by a commando', () => {
    const w = dropped()
    walkThrough(w, 'B')
    const b = w.unit('B')!
    expect(b.x).toBeLessThan(100)
    expect(w.object('CEPO1')).toMatchObject({ state: TRAP.armed, frame: 0 })
    expect(w.takeSounds()).toEqual([])
  })

  it('springs under a soldier: it shuts, SWCH sounds, and the soldier dies there', () => {
    const w = dropped()
    const trap = w.object('CEPO1')!
    const s = w.unit('S')!
    walkThrough(w, 'S')
    run(w, 5)
    // It sprang on the way, and caught the soldier: MSGA_IMPACTO of type 0xe. Falling, he is still
    // pushed out of it, as of any other body (`shove`): to where they no longer touch.
    expect(trap).toMatchObject({ state: TRAP.sprung, frame: 2, playback: 1 })
    expect(s.death).not.toBeNull()
    expect(Math.hypot(s.x - trap.x, s.y - trap.y)).toBeLessThan(s.radius + trap.radius + 0.1)
    // Sprung once: one sound.
    expect(w.takeSounds()).toEqual([{ ...TRAP_SOUND, at: [171, 150] }])
  })

  it('is not sprung by a body: ClassAcMuerte takes it out of the physics list', () => {
    const w = dropped()
    const trap = w.object('CEPO1')!
    const s = w.unit('S')!
    w.impact(s, { type: 1, power: 0, from: null })
    for (let t = 0; t < 100 && s.death?.phase !== 'body'; t++) w.step()
    expect(s.death?.phase).toBe('body')
    s.x = s.prevX = trap.x
    s.y = s.prevY = trap.y
    run(w, 3)
    expect(trap.state).toBe(TRAP.armed)
  })

  it('is sprung by a soldier still falling, who is in the physics list until he is a body', () => {
    const w = dropped()
    const trap = w.object('CEPO1')!
    const s = w.unit('S')!
    s.x = s.prevX = trap.x
    s.y = s.prevY = trap.y
    w.impact(s, { type: 1, power: 0, from: null })
    w.step()
    expect(s.death?.phase).not.toBe('body')
    expect(trap.state).toBe(TRAP.sprung)
  })

  it('is not sprung by one with no side (FUN_0040893b gives 0)', () => {
    const cells = Array.from({ length: 30 }, (_, i) => ({ c: i % 10, r: Math.floor(i / 10) }))
    const w = new World(
      buildNavMesh(gridSec(cells, 10, 3)),
      [unit('A', 150, 150, SAPPER), { ...unit('S', 850, 250, null), side: 0 }],
      { objects: [TRAP_INIT] },
    )
    dropped(w)
    const trap = w.object('CEPO1')!
    const s = w.unit('S')!
    s.x = s.prevX = trap.x
    s.y = s.prevY = trap.y
    run(w, 3)
    expect(trap.state).toBe(TRAP.armed)
    expect(s.death).toBeNull()
  })

  it('springs as soon as a soldier cylinder touches it, and shuts in 4 ticks', () => {
    const w = dropped()
    const trap = w.object('CEPO1')!
    const s = w.unit('S')!
    // 19.9 apart: the two cylinders of 10 overlap.
    s.x = s.prevX = trap.x + 19.9
    s.y = s.prevY = trap.y
    w.step()
    expect(trap).toMatchObject({ state: TRAP.sprung, frame: 0 })
    run(w, 3)
    expect(trap.frame).toBe(2)
  })

  it('sprung, can be picked up, and is armed again when it is put down', () => {
    const w = dropped()
    const trap = w.object('CEPO1')!
    const s = w.unit('S')!
    s.x = s.prevX = trap.x + 10
    s.y = s.prevY = trap.y + 10
    w.step()
    expect(trap.state).toBe(TRAP.sprung)
    run(w, 5)
    pickUp(w)
    run(w, 17)
    expect(trap.holder).toBe('A')
    dropped(w)
    expect(trap).toMatchObject({ shown: true, state: TRAP.armed, frame: 0, playback: 0 })
  })

  it('puts nothing down and says nothing with every direction against a wall', () => {
    const mesh = buildNavMesh(gridSec([{ c: 0, r: 0 }], 1, 1, 40))
    const w = new World(mesh, [unit('A', 20, 20, SAPPER)], { objects: [TRAP_INIT] })
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'CEPO' })
    w.step()
    expect(lines(w)).toEqual([])
    expect(a.verb).toMatchObject({ verb: 'CEPO', phase: 'end' })
    expect(w.object('CEPO1')!.holder).toBe('A')
    expect(stack(a)).toContain('CEPO')
  })
})
