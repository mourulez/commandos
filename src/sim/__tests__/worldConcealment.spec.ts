import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { verbStack, type KitInput } from '../verbs'
import { seeThrough, World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** COMANDO.ANM and LANCHIST.ANM, with what these verbs play. */
const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  ARRASTRARSE: { ...seq('ARRASTRARSE', 8, 30, 0), directions: 16 },
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  AGACHARSE: { ...seq('AGACHARSE', 3, 0, 6, false), directions: 16 },
  CAMUFLARSE: seq('CAMUFLARSE', 19, 0, 60, false),
  BUCEAR: seq('BUCEAR', 6, 0, 40),
}

const KIT: KitInput = {
  items: ['PISTOLA', 'MANO', 'CAMUFLARSE', 'TRAJEBUZO'].map((v) => ({
    token: `IT_${v}`,
    available: true,
  })),
  actions: [{ name: 'auGoto', charisma: 200 }],
}

/**
 * A strip of 10 cells of 100 × 100, by sector type: ground, snow, ground, shallow water ×3, deep
 * water ×3, ground.
 */
const TYPES = [0, 2, 0, 1, 1, 1, 3, 3, 3, 0]

function world(x: number) {
  const cells = TYPES.map((typeId, c) => ({ c, r: 0, typeId }))
  const mesh = buildNavMesh(gridSec(cells, 10, 1))
  const unit: UnitInit = {
    id: 'A',
    anim: 'COMANDO',
    x,
    y: 50,
    angle: 0,
    sequences: SEQUENCES,
    leavesFootprints: false,
    kit: KIT,
  }
  return new World(mesh, [unit])
}

const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}
const lines = (w: World) => w.takeSaid().map((s) => s.line)
const stack = (u: Unit) => verbStack([u.kit!]).map((e) => e.id)

describe('camouflage', () => {
  it('buries itself on snow: NM, 60 ticks of CAMUFLARSE, then camouflaged on its last frame', () => {
    const w = world(150)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(a.verb).toMatchObject({ verb: 'CAMUFLARSE', phase: 'act', state: 7, ticks: 0 })
    // State 1 asks for the animation after the tick's movement: it plays from the next one.
    expect(a.pose).toEqual({ name: 'CAMUFLARSE', speed: 1 })
    run(w, 59)
    expect(a.sequence).toBe('CAMUFLARSE')
    expect(a.verb).toMatchObject({ state: 7, ticks: 59 })
    expect(a.camouflaged).toBe(false)
    w.step()
    expect(a.verb).toMatchObject({ state: 4, ticks: 60 })
    w.step()
    expect(a.verb).toMatchObject({ phase: 'hold', state: 5 })
    expect(a.camouflaged).toBe(true)
    expect(a.frame).toBe(18)
    expect(a.arbiter?.owner?.name).toBe('AuCamuflarse')
    run(w, 100)
    expect(a.camouflaged).toBe(true)
    expect([a.sequence, a.frame]).toEqual(['CAMUFLARSE', 18])
    expect(lines(w)).toEqual([])
  })

  it('cannot off snow or sand: IM, and nothing else', () => {
    const w = world(50)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    run(w, 80)
    expect(lines(w)).toEqual(['IM'])
    expect(a.verb).toMatchObject({ phase: 'end', result: 'IM', stub: false })
    expect(a.camouflaged).toBe(false)
    expect(a.sequence).toBe('REPOSO')
    expect(a.arbiter?.owner).toBeNull()
  })

  it('cannot while seen, and gives up if seen while burying', () => {
    const w = world(150)
    const a = w.unit('A')!
    a.seen = true
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    w.step()
    expect(lines(w)).toEqual(['IM'])
    expect(a.verb?.result).toBe('IM')

    a.seen = false
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    run(w, 10)
    a.seen = true
    w.step()
    expect(lines(w)).toEqual(['NM', 'IM'])
    expect(a.verb).toMatchObject({ phase: 'end', result: 'IM', state: 0 })
    expect(a.camouflaged).toBe(false)
    expect(a.pose).toBeNull()
  })

  it('stops a walk; while it hides, the map taps do nothing and only its verb shows', () => {
    const w = world(50)
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'A', x: 160, y: 50, run: false })
    run(w, 40)
    expect(a.sector).toBe(1)
    w.command({ type: 'moveTo', unit: 'A', x: 280, y: 50, run: false })
    w.step()
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    w.step()
    expect(a.path).toEqual([])
    // From the start of the action, not only once hidden.
    expect(stack(a)).toEqual(['CAMUFLARSE'])
    run(w, 70)
    expect(a.camouflaged).toBe(true)
    expect(seeThrough(a)).toBe(true)
    w.takeSaid()

    // The tap goes to the camouflage, which ignores it: no walk, no MV.
    w.command({ type: 'moveTo', unit: 'A', x: 50, y: 50, run: false })
    run(w, 5)
    expect(lines(w)).toEqual([])
    expect(a.camouflaged).toBe(true)
    expect(a.path).toEqual([])
    // And a verb that does not show is not run.
    w.command({ type: 'verb', unit: 'A', verb: 'AGACHARSE' })
    run(w, 10)
    expect(a.crouched).toBe(false)
    expect(a.camouflaged).toBe(true)
  })

  it('its verb again gets it up, and the stack comes back', () => {
    const w = world(150)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    run(w, 70)
    w.command({ type: 'verb', unit: 'A', verb: 'CAMUFLARSE' })
    w.step()
    expect(lines(w)).toEqual(['NM', 'NM'])
    expect(a.camouflaged).toBe(false)
    expect(seeThrough(a)).toBe(false)
    expect(a.verb).toMatchObject({ verb: 'CAMUFLARSE', phase: 'end' })
    expect(a.kit!.running).toBeNull()
    expect(a.sequence).toBe('REPOSO')
    expect(a.arbiter?.owner).toBeNull()
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'CAMUFLARSE'])

    w.command({ type: 'moveTo', unit: 'A', x: 50, y: 50, run: false })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.sequence).toBe('ANDAR')
  })
})

describe('the diving suit', () => {
  it('dives in shallow water: NM, BUCEAR, and the motor is the dive', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(a.diving).toBe(true)
    expect(a.verb).toMatchObject({ verb: 'TRAJEBUZO', phase: 'hold' })
    expect(a.sequence).toBe('BUCEAR')
    expect(a.arbiter?.owner?.name).toBe('AuBucear')
    // Looping by time: 40 ticks a cycle of 6 frames.
    run(w, 20)
    expect(a.frame).toBe(3)
  })

  it('unseen, leaves the list the soldiers look in; seen, only once nobody sees it', () => {
    const w = world(450)
    const a = w.unit('A')!
    const listed = () => w.sightTargets().some((t) => t.id === 'A')
    // Seen when it dives (FL_VISTOAUX of the last tick): still there, as a diver.
    a.seen = true
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    a.seen = true
    expect(a.diving).toBe(true)
    expect(a.unlisted).toBe(false)
    expect(listed()).toBe(true)
    // Nobody sees it in a tick: out of the list (FUN_00422840), whoever looks next.
    a.seen = false
    w.step()
    expect(a.unlisted).toBe(true)
    expect(listed()).toBe(false)
    a.seen = true
    w.step()
    expect(listed()).toBe(false)
    // Out of the water, back in the list (FUN_00422d50).
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(a.diving).toBe(false)
    expect(listed()).toBe(true)
  })

  it('its verb shows only where it can dive', () => {
    const w = world(305)
    const a = w.unit('A')!
    expect(stack(a)).not.toContain('TRAJEBUZO')
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(a.diving).toBe(false)
    expect(a.verb).toBeNull()
    expect(lines(w)).toEqual([])
    w.command({ type: 'moveTo', unit: 'A', x: 450, y: 50, run: false })
    run(w, 200)
    expect(stack(a)).toContain('TRAJEBUZO')
  })

  it('while diving the stack is the suit alone, and the map taps walk with the dive', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(stack(a)).toEqual(['TRAJEBUZO'])
    expect(a.sound).toEqual({ effect: 'BUCE', volume: 0.75 })
    w.takeSaid()
    w.command({ type: 'moveTo', unit: 'A', x: 550, y: 50, run: false })
    w.step()
    expect(lines(w)).toEqual(['MV'])
    expect(a.arbiter?.owner?.name).toBe('AuBucear')
    expect(a.path.length).toBeGreaterThan(0)
  })

  it('walks into deep water at full speed, diving, but not out onto land', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    w.command({ type: 'moveTo', unit: 'A', x: 750, y: 50, run: false })
    w.step()
    expect(a.route).not.toBeNull()
    // Up to speed once the simulator has caught up (2, 2.4, 2.48…).
    run(w, 4)
    expect(a.stepDistance).toBeCloseTo(2.5)
    run(w, 200)
    expect(a.sector).toBe(7)
    expect(a.diving).toBe(true)
    expect(a.verb?.phase).toBe('hold')
    expect(a.sequence).toBe('BUCEAR')

    // Land is off a diver's graph: an order onto it is moved to the water next to it.
    w.command({ type: 'moveTo', unit: 'A', x: 250, y: 50, run: false })
    run(w, 400)
    expect(a.sector).toBe(3)
    expect(a.x).toBeGreaterThan(300)
    expect(a.x).toBeLessThan(320)
  })

  it('a walker in water goes at half speed and stops at the deep water', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'A', x: 650, y: 50, run: false })
    run(w, 5)
    expect(a.stepDistance).toBeCloseTo(1.25)
    run(w, 400)
    expect(a.sector).toBe(5)
  })

  it('in deep water the stack is empty; in shallow water the suit gets it out', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    w.command({ type: 'moveTo', unit: 'A', x: 750, y: 50, run: false })
    run(w, 200)
    expect(stack(a)).toEqual([])
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(a.diving).toBe(true)

    w.command({ type: 'moveTo', unit: 'A', x: 450, y: 50, run: false })
    run(w, 200)
    expect(stack(a)).toEqual(['TRAJEBUZO'])
    w.takeSaid()
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(lines(w)).toEqual(['NM'])
    expect(a.diving).toBe(false)
    expect(a.sound).toBeNull()
    expect(a.verb).toMatchObject({ phase: 'end', result: 'done' })
    expect(a.sequence).toBe('REPOSO')
    expect(a.arbiter?.owner).toBeNull()
    expect(stack(a)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'CAMUFLARSE', 'TRAJEBUZO'])
  })

  it('comes out right by the shore, over the land, and not touching the deep water', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    w.command({ type: 'moveTo', unit: 'A', x: 595, y: 50, run: false })
    run(w, 200)
    // In the shallow water still, but his body is over the deep one.
    expect(a.sector).toBe(5)
    expect(stack(a)).toEqual([])

    w.command({ type: 'moveTo', unit: 'A', x: 250, y: 50, run: false })
    run(w, 400)
    expect(a.x - a.radius).toBeLessThan(300)
    expect(stack(a)).toEqual(['TRAJEBUZO'])
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(a.diving).toBe(false)
    w.command({ type: 'moveTo', unit: 'A', x: 250, y: 50, run: false })
    run(w, 200)
    expect(Math.abs(a.x - 250)).toBeLessThan(3)
  })

  it('on foot, dives by the deep water, a wall to him', () => {
    const w = world(450)
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'A', x: 650, y: 50, run: false })
    run(w, 400)
    expect(a.x + a.radius).toBeGreaterThan(600)
    w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
    w.step()
    expect(a.diving).toBe(true)
  })

  it('the same orders give the same state', () => {
    const play = () => {
      const w = world(450)
      w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
      w.step()
      w.command({ type: 'moveTo', unit: 'A', x: 720, y: 30, run: true })
      run(w, 90)
      w.command({ type: 'moveTo', unit: 'A', x: 420, y: 70, run: false })
      run(w, 90)
      w.command({ type: 'verb', unit: 'A', verb: 'TRAJEBUZO' })
      run(w, 10)
      const a = w.unit('A')!
      return JSON.stringify([
        a.x,
        a.y,
        a.angle,
        a.diving,
        a.sequence,
        a.frame,
        a.verb,
        w.takeSaid(),
      ])
    }
    expect(play()).toBe(play())
  })
})
