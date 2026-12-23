import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { CRAFT_TYPE, CRAFT_USE, type CraftParams } from '../craft'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { askToPickUp, RAFT } from '../objects'
import { verbStack, type KitInput } from '../verbs'
import { World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** LANCHIST.ANM, as far as the raft goes: EMBARCADO, two frames every 65 rowed. */
const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  EMBARCADO: seq('EMBARCADO', 2, 65, 0),
}

/** ZODIAC.MAC's acPilotaje and MotorBalsa. */
const ZODIAC: CraftParams = {
  type: CRAFT_TYPE.raft,
  normalSpeed: 5,
  fastSpeed: 10,
  canShoot: true,
  toLand: false,
  seats: [
    { entry: [15, 0, 0], drawn: true, animation: 'EMBARCADO', angle: 180, exitAngle: 30 },
    { entry: [-15, 6, 0], drawn: true, animation: 'EMBARCADO', angle: 0, exitAngle: -60 },
    { entry: [-15, -6, 0], drawn: true, animation: 'EMBARCADO', angle: 0, exitAngle: 130 },
  ],
  sharesImpact: true,
  takesSide: true,
  givesSideBack: false,
  runsOver: false,
  force: 0,
  open: true,
  motor: { kind: 'raft', maxSpeed: 4, radius: 30, hull: [], sequence: 'ANDAR', sound: 'REMA' },
}

const kit = (items: string[], actions: string[]): KitInput => ({
  items: items.map((token) => ({ token, available: true })),
  actions: actions.map((name) => ({ name, charisma: 200 })),
})

/** The marine: acUsaHab `.HABILIDAD BALSA`, auUsarVehiculo `.VEHICULOS BALSA`, the diving suit. */
const MARINE = kit(
  ['IT_PISTOLA', 'IT_MANO', 'IT_TRAJEBUZO'],
  ['auGoto', 'auUsar', 'auUsarVehiculo'],
)
/** The green beret: acUsaHab and auUsarVehiculo with no skill. */
const BERET = kit(['IT_PISTOLA', 'IT_MANO', 'IT_CUCHILLO'], ['auGoto', 'auUsar', 'auUsarVehiculo'])

/**
 * Twelve cells of 100 × 100 by three rows: ground up to x = 500, shallow water (500–600), then
 * deep water. The raft afloat in the shallow water by the shore, at (540, 150); the marine and the
 * green beret on the ground.
 */
function world() {
  const typeOf = (c: number) => (c < 5 ? 0 : c === 5 ? 1 : 3)
  const cells = Array.from({ length: 36 }, (_, i) => ({
    c: i % 12,
    r: Math.floor(i / 12),
    typeId: typeOf(i % 12),
  }))
  const mesh = buildNavMesh(gridSec(cells, 12, 3))
  const unit = (id: string, x: number, k: KitInput, skills: number): UnitInit => ({
    id,
    name: id,
    anim: 'LANCHIST',
    x,
    y: 150,
    angle: 0,
    sequences: SEQUENCES,
    leavesFootprints: false,
    kit: k,
    rider: { skills, use: skills ? CRAFT_USE.water : 0 },
  })
  return new World(
    mesh,
    [unit('LANCHERO', 300, MARINE, CRAFT_TYPE.raft), unit('COMANDO', 250, BERET, 0)],
    {
      objects: [
        {
          id: 'BALSA',
          kind: 'raft',
          macro: 'ZODIAC',
          anim: 'BARCA',
          sequences: { ANDAR: seq('ANDAR', 1, 0, 0) },
          radius: 30,
          height: 40,
          holder: null,
          x: 540,
          y: 150,
          angle: 0,
          craft: ZODIAC,
        },
      ],
    },
  )
}

/** Steps until `done`, at most `max` ticks; returns how many it took. */
function until(w: World, done: () => boolean, max = 600) {
  let ticks = 0
  while (!done() && ticks < max) {
    w.step()
    ticks++
  }
  return ticks
}
const stack = (...units: Unit[]) => verbStack(units.map((u) => u.kit!)).map((e) => e.id)

describe('getting into the raft, driving it and getting out', () => {
  it('a tap on it takes the marine to the shore and in, at the helm; the stack is BARCA', () => {
    const w = world()
    const a = w.unit('LANCHERO')!
    const raft = w.object('BALSA')!
    expect(raft.state).toBe(RAFT.afloat)
    expect(w.canUse('LANCHERO', 'BALSA')).toBe(true)
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(w, () => a.aboard !== null)
    expect(a.aboard).toEqual({ craft: 'BALSA', seat: 0, pilot: true })
    expect(raft.craft!.pilot).toBe('LANCHERO')
    expect([a.x, a.y]).toEqual([raft.x, raft.y])
    expect(stack(a)).toEqual(['BARCA', 'TRAJEBUZO'])
    // In it, a tap on the raft is not a use.
    expect(w.canUse('LANCHERO', 'BALSA')).toBe(false)
  })

  it('the pilot rows it where the tap is, and stops near it; the rowing sounds meanwhile', () => {
    const w = world()
    const a = w.unit('LANCHERO')!
    const raft = w.object('BALSA')!
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(w, () => a.aboard !== null)
    w.command({ type: 'moveTo', unit: 'LANCHERO', x: 900, y: 150, run: false })
    w.step()
    w.step()
    w.step()
    expect(raft.sound).toEqual({ effect: 'REMA', volume: expect.any(Number) })
    until(w, () => raft.craft!.order === null)
    expect(Math.hypot(900 - raft.x, 150 - raft.y)).toBeLessThanOrEqual(17)
    expect([a.x, a.y]).toEqual([raft.x, raft.y])
    expect(a.sequence).toBe('EMBARCADO')
  })

  it('two commandos sent to it in the same tick both get in, the marine at the helm', () => {
    const w = world()
    const a = w.unit('LANCHERO')!
    const b = w.unit('COMANDO')!
    w.command({ type: 'use', unit: 'COMANDO', object: 'BALSA' })
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    w.step()
    until(w, () => a.use === null && b.use === null)
    expect(a.aboard).toMatchObject({ craft: 'BALSA', seat: 0, pilot: true })
    expect(b.aboard).toMatchObject({ craft: 'BALSA', pilot: false })
  })

  it('a passenger sits behind, cannot row, and shares BARCA with the pilot', () => {
    const w = world()
    const a = w.unit('LANCHERO')!
    const b = w.unit('COMANDO')!
    const raft = w.object('BALSA')!
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(w, () => a.aboard !== null)
    expect(w.canUse('COMANDO', 'BALSA')).toBe(true)
    w.command({ type: 'use', unit: 'COMANDO', object: 'BALSA' })
    until(w, () => b.aboard !== null)
    expect(b.aboard).toEqual({ craft: 'BALSA', seat: 1, pilot: false })
    expect(stack(b)).toEqual(['BARCA'])
    expect(stack(a, b)).toEqual(['BARCA'])
    const x = raft.x
    w.command({ type: 'moveTo', unit: 'COMANDO', x: 900, y: 150, run: false })
    for (let i = 0; i < 20; i++) w.step()
    expect(raft.x).toBe(x)
  })

  it('BARCA in deep water: the raft stops and nobody can get out (IM); by the shore, out', () => {
    const w = world()
    const a = w.unit('LANCHERO')!
    const raft = w.object('BALSA')!
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(w, () => a.aboard !== null)
    w.command({ type: 'moveTo', unit: 'LANCHERO', x: 900, y: 150, run: false })
    until(w, () => raft.x > 800)
    w.takeSaid()
    w.command({ type: 'verb', unit: 'LANCHERO', verb: 'BARCA' })
    until(w, () => a.verb?.phase === 'end')
    expect(a.aboard).not.toBeNull()
    expect(w.takeSaid().map((s) => s.line)).toContain('IM')
    const stopped = Math.hypot(raft.craft!.vehicle.lastStep.dx, raft.craft!.vehicle.lastStep.dy)
    expect(stopped).toBeLessThan(0.01)

    w.command({ type: 'moveTo', unit: 'LANCHERO', x: 560, y: 150, run: false })
    w.step()
    until(w, () => raft.craft!.order === null)
    w.command({ type: 'verb', unit: 'LANCHERO', verb: 'BARCA' })
    until(w, () => a.aboard === null)
    expect(a.aboard).toBeNull()
    expect(raft.craft!.pilot).toBeNull()
    expect(raft.craft!.occupants).toEqual([null, null, null])
    expect(w.mesh.sectors[a.sector]!.walkable).toBe(true)
    // On foot again: its stack is back, and the raft can be got into again.
    expect(stack(a)).not.toContain('BARCA')
    expect(stack(a)).toContain('PISTOLA')
    expect(w.canUse('LANCHERO', 'BALSA')).toBe(true)
  })

  it('the diving suit takes the marine out onto the water, diving', () => {
    const w = world()
    const a = w.unit('LANCHERO')!
    const raft = w.object('BALSA')!
    w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(w, () => a.aboard !== null)
    w.command({ type: 'moveTo', unit: 'LANCHERO', x: 900, y: 150, run: false })
    until(w, () => raft.x > 800)
    w.command({ type: 'verb', unit: 'LANCHERO', verb: 'TRAJEBUZO' })
    until(w, () => a.aboard === null)
    expect(a.diving).toBe(true)
    expect(a.kit!.running).toBe('TRAJEBUZO')
    expect(w.mesh.sectors[a.sector]!.water).toBe(true)
  })

  it('a raft with somebody in it is not folded', () => {
    const w = world()
    const b = w.unit('COMANDO')!
    w.command({ type: 'use', unit: 'COMANDO', object: 'BALSA' })
    until(w, () => b.aboard !== null)
    expect(b.aboard?.seat).toBe(1)
    const raft = w.object('BALSA')!
    expect(askToPickUp(raft)).toBe(false)
    w.step()
    expect(raft.state).toBe(RAFT.afloat)
  })
})
