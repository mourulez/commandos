import { describe, expect, it } from 'vitest'

import type { EntityPatrolCombat } from '@/formats/entities'

import { FL, type SightTarget } from '../sight'
import { createGun, GUN_MODE } from '../soldierGun'
import {
  type CorporalMemory,
  type PlaceMemory,
  sendPlace,
  SOLDIER_MODE,
  type Squad,
  SQUAD_STATE,
  squadBehaviours,
  TARGET_MODE,
} from '../squad'
import { arrests, memberAttacking, type SquadHost, stepSquad } from '../squadBrain'
import { createWatch } from '../watch'
import type { Unit } from '../world'

const COMBAT: EntityPatrolCombat = {
  corporalWeapon: 'METRALLETA',
  soldierWeapon: 'METRALLETA',
  soldiersAttack: 5,
  tolerance: 100,
  distance: 200,
  reload: 15,
  nonstop: true,
  jail: null,
}

/** A patrol at its places with nothing around it: who sees whom, and where each walks, is told. */
function patrol(places: [number, number][], combat: Partial<EntityPatrolCombat> = {}) {
  const ids = places.map((_, i) => (i === 0 ? 'C' : `S${i}`))
  const behaviours = squadBehaviours(
    ids,
    undefined,
    { columns: 2, formX: 40, formY: 30 },
    { ...COMBAT, ...combat },
  )
  const units = ids.map(
    (id, i) =>
      ({
        id,
        x: places[i]![0],
        y: places[i]![1],
        z: 0,
        angle: 0,
        death: null,
        behaviour: behaviours[i],
        gun: createGun({ weapon: 1, reload: 15 }, 1, { draw: 5, fire: 3 }),
        watch: createWatch({ sweep: 50, period: 50, elliptic: false }, id),
      }) as unknown as Unit,
  )
  const sights = new Map<string, SightTarget[]>()
  const log: string[] = []
  let way: ReturnType<SquadHost['walk']> = 'walking'
  const host: SquadHost = {
    unit: (id) => units.find((u) => u.id === id),
    sees: (u) => sights.get(u.id) ?? [],
    stop: (u) => log.push(`${u.id} stops`),
    face: (u, angle) => {
      u.angle = angle % 360
    },
    walk: (u, [x, y], direct, speed) => {
      log.push(`${u.id} to ${x},${y}${direct ? ' straight' : ''} at ${speed}`)
      return direct ? 'walking' : way
    },
    sound: (u, effect) => log.push(`${u.id} ${effect}`),
  }
  const squad = behaviours[0]!.squad as Squad
  return {
    units,
    squad,
    corporal: squad.memory as CorporalMemory,
    soldier: (id: string) => squad.soldiers.get(id) as PlaceMemory,
    sights,
    /** From now on `ids` see these commandos, and nobody else sees anything. */
    see(seers: string[], ...seen: [string, number, number][]) {
      sights.clear()
      for (const id of seers) sights.set(id, seen.map(commando))
    },
    seeDead: (by: string, id: string) =>
      sights.set(by, [{ ...commando([id, 0, 0]), flags: FL.DEAD | FL.DEAD_ALLY }]),
    noWay: (is: typeof way) => (way = is),
    /** One tick; what was asked of the world in it. */
    step(ticks = 1) {
      log.length = 0
      for (let t = 0; t < ticks; t++) stepSquad(squad, host)
      return [...log]
    },
  }
}

const commando = ([id, x, y]: [string, number, number]): SightTarget => ({
  id,
  x,
  y,
  z: 0,
  radius: 10,
  height: 40,
  side: 2,
  flags: FL.ALLY,
})
const rounded = (p: readonly number[]) => p.map((v) => Math.round(v * 10) / 10)

describe('arrests: the only condition that keeps a patrol from reacting', () => {
  it('has a jail and is not NONSTOP', () => {
    expect(arrests({ ...COMBAT, nonstop: false, jail: 'CARCEL' })).toBe(true)
    expect(arrests({ ...COMBAT, nonstop: true, jail: 'CARCEL' })).toBe(false)
    expect(arrests({ ...COMBAT, nonstop: false, jail: null })).toBe(false)
  })

  it('one that arrests does nothing yet', () => {
    const p = patrol(
      [
        [0, 0],
        [30, 20],
      ],
      { nonstop: false, jail: 'CARCEL' },
    )
    p.see(['C', 'S1'], ['A', 200, 0])
    expect(p.step(5)).toEqual([])
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.gather, targets: [] })
  })
})

describe('the sharing out of the targets (FUN_005467c0)', () => {
  const three: [number, number][] = [
    [0, 0],
    [30, 20],
    [30, -20],
    [60, 20],
  ]
  /** Which way from the target its point is, the corporal's way being 0. */
  const fan = (p: ReturnType<typeof patrol>, id: string) => {
    const [x, y] = p.soldier(id).offset
    expect(Math.hypot(x, y)).toBeCloseTo(200)
    const angle = (Math.atan2(y, x) * 180) / Math.PI - 180
    return Math.round((((angle + 180) % 360) + 360) % 360) - 180
  }

  it('one commando for three: all go, their points at -45, 0 and 45 from the corporal', () => {
    const p = patrol(three)
    p.see(['C'], ['A', 400, 0])
    p.step()
    const ids = ['S1', 'S2', 'S3']
    expect(ids.map((id) => p.soldier(id).target)).toEqual(['A', 'A', 'A'])
    // The nearest to it chooses first.
    expect(['S3', 'S1', 'S2'].map((id) => fan(p, id))).toEqual([-45, 0, 45])
  })

  it('two for three: one each, straight at the corporal, and the third for the first', () => {
    const p = patrol(three)
    p.see(['C'], ['A', 400, 0], ['B', 0, 400])
    p.step()
    expect(['S3', 'S1', 'S2'].map((id) => p.soldier(id).target)).toEqual(['A', 'B', 'A'])
    expect(rounded(p.soldier('S1').offset)).toEqual([0, -200])
    expect(rounded(p.soldier('S3').offset)).toEqual([-200, 0])
  })

  it('NSOLDIERSATTACK for each at most: the rest, to their starting places', () => {
    const p = patrol(three, { soldiersAttack: 1 })
    p.see(['C'], ['A', 400, 0])
    p.step()
    expect(['S1', 'S2', 'S3'].map((id) => p.soldier(id).target)).toEqual([null, null, 'A'])
    expect(p.soldier('S1')).toMatchObject({
      mode: SOLDIER_MODE.follow,
      follow: { ref: 'C', across: -20, along: 30, speed: 2 },
    })
    expect(p.soldier('S2').follow).toMatchObject({ ref: 'C', across: 20, along: 30 })
  })

  it('keeps each one on its target and its point while they last', () => {
    const p = patrol(three)
    p.see(['C'], ['A', 400, 0], ['B', 0, 400])
    p.step()
    const before = ['S1', 'S2', 'S3'].map((id) => [p.soldier(id).target, p.soldier(id).offset])
    p.see(['C'], ['A', 0, 380], ['B', 380, 0])
    p.step(3)
    const after = ['S1', 'S2', 'S3'].map((id) => [p.soldier(id).target, p.soldier(id).offset])
    expect(after).toEqual(before)
  })
})

describe('a patrol that arrests nobody', () => {
  const two: [number, number][] = [
    [0, 0],
    [30, 20],
    [30, -20],
  ]

  it('ALTO and ATAK once, by the corporal, whoever sees him; they aim, and fire a tick later', () => {
    const p = patrol(two)
    p.see(['S1'], ['A', 300, 0])
    const first = p.step()
    expect(first.filter((l) => /AL?TA?/.test(l))).toEqual(['C ALTO', 'C ATAK'])
    expect(p.corporal).toMatchObject({
      state: SQUAD_STATE.conflict,
      speed: 1.5,
      targets: [{ id: 'A', mode: TARGET_MODE.attack, at: [300, 0, 0], by: [30, 20, 0] }],
    })
    // He does not see him: he runs there, at twice his speed.
    expect(first).toContain('C to 300,0 straight at 3')
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.going, order: { fireNow: false } })
    p.step()
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.aiming, order: { fireNow: true } })
    // The other sees nobody, and goes on.
    expect(p.soldier('S2').mode).toBe(SOLDIER_MODE.going)
    const third = p.step()
    expect(p.soldier('S1').mode).toBe(SOLDIER_MODE.firing)
    expect(p.units[1]!.gun).toMatchObject({ mode: GUN_MODE.fire, target: 'A' })
    expect(third.filter((l) => l.startsWith('C AL') || l.startsWith('C AT'))).toEqual([])
  })

  it('the corporal who sees him stands and fires from the first tick', () => {
    const p = patrol(two)
    p.see(['C'], ['A', 0, 300])
    expect(p.step()).toContain('C stops')
    expect(p.units[0]!.gun).toMatchObject({ mode: GUN_MODE.fire, target: 'A', angle: 90 })
    expect(memberAttacking(p.units[0]!)).toBe(true)
  })

  it('a soldier is marked as attacking a change of mode late (FUN_00541fd0)', () => {
    const p = patrol(two)
    const s = p.soldier('S1')
    const marks: [number, boolean][] = []
    const step = () => {
      p.step()
      marks.push([s.mode, memberAttacking(p.units[1]!)])
    }
    p.see(['C', 'S1'], ['A', 300, 0])
    step()
    step()
    step()
    // Its AcVigilar lets go of him, and it runs after him.
    p.see(['C'], ['A', 300, 0])
    p.units[1]!.watch!.fixed = false
    step()
    expect(marks).toEqual([
      [SOLDIER_MODE.going, false],
      [SOLDIER_MODE.aiming, false],
      [SOLDIER_MODE.firing, true],
      [SOLDIER_MODE.going, true],
    ])
    // Sent back to its place firing, it keeps the mark until the next order.
    s.mode = SOLDIER_MODE.firing
    const unit = (id: string) => p.units.find((u) => u.id === id)
    sendPlace(p.squad, unit, 'S1', 0, true)
    expect(s).toMatchObject({ mode: SOLDIER_MODE.follow, attacking: true })
    sendPlace(p.squad, unit, 'S1', 0, true)
    expect(s.attacking).toBe(false)
  })

  it('in formation its eyes go to its reference with each order, and whenever it sees it', () => {
    const p = patrol(two)
    const watch = p.units[1]!.watch!
    const unit = (id: string) => p.units.find((u) => u.id === id)
    sendPlace(p.squad, unit, 'S1', 0, true)
    expect(watch).toMatchObject({ fixed: true, fixedOn: 'C', point: [0, 0, 0] })
    p.units[0]!.x = 5
    // Every order, and not only the first (FUN_00543dc0).
    watch.fixed = false
    sendPlace(p.squad, unit, 'S1', 0, true)
    expect(watch).toMatchObject({ fixed: true, fixedOn: 'C', point: [5, 0, 0] })
    // Let go, it is fixed again by seeing it, which it only does while it attacks.
    watch.fixed = false
    p.step()
    expect(watch.fixed).toBe(false)
    p.sights.set('S1', [{ ...commando(['C', 7, 0]), side: 1, flags: FL.GERMAN_ATTACKING }])
    p.step()
    expect(watch).toMatchObject({ fixed: true, fixedOn: 'C', point: [7, 0, 0] })
    // And it is no commando to tell of.
    expect(p.corporal.targets).toEqual([])
  })

  it('without leave to fire it aims only near, on its point, or with it 90 degrees away', () => {
    const aims = (at: [number, number], offset: [number, number]) => {
      const p = patrol(two)
      p.see(['S1'], ['A', ...at])
      p.step()
      const s = p.soldier('S1')
      // As with a target only watched: nothing new for it.
      Object.assign(s, { flagged: false, offset })
      s.order!.offset = offset
      p.corporal.targets[0]!.changed = false
      p.corporal.changed = false
      p.step()
      return s.mode === SOLDIER_MODE.aiming
    }
    // S1 is at (30, 20).
    expect(aims([400, 20], [0, 0])).toBe(false)
    expect(aims([170, 20], [0, 0])).toBe(true)
    expect(aims([400, 20], [-368, 0])).toBe(true)
    expect(aims([400, 20], [-400, 0])).toBe(true)
  })

  it('lets a target go when somebody sees it dead, and gathers', () => {
    const p = patrol(two)
    p.see(['C'], ['A', 300, 0])
    p.step(3)
    p.see([])
    p.seeDead('S1', 'A')
    p.step()
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.gather, targets: [], speed: 1.25 })
    expect(p.units[0]!.gun!.mode).toBe(GUN_MODE.none)
    expect(['S1', 'S2'].map((id) => p.soldier(id).target)).toEqual([null, null])
    // In that very tick each place goes to whoever is nearest: S2, on the left, the first one.
    expect(p.corporal.order).toEqual(['S2', 'S1'])
  })

  it('a soldier at his last place turns 40 ticks round, and the target is forgotten', () => {
    const p = patrol(two)
    p.see(['S1'], ['A', 300, 0])
    p.step(3)
    p.see([])
    // Its AcVigilar lets go of him (4 ticks without him), and it is there.
    p.units[1]!.watch!.fixed = false
    p.step()
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.going, seen: 1 })
    p.units[1]!.watch!.fixed = false
    Object.assign(p.units[1]!, { x: 299, y: 0, angle: 0 })
    p.step()
    expect(p.soldier('S1')).toMatchObject({ seen: 0, spin: 1 })
    p.step(39)
    expect(p.units[1]!.angle).toBe(351)
    expect(p.corporal.targets.length).toBe(1)
    p.step()
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.idle, target: null })
    expect(p.corporal.targets).toEqual([])
    p.step()
    expect(p.corporal.state).toBe(SQUAD_STATE.gather)
  })

  it('with no way to him, it tries where the one who saw him was, and then gives up', () => {
    const p = patrol(two)
    p.see(['C'], ['A', 300, 0])
    p.step()
    p.noWay('none')
    p.units[1]!.watch!.fixed = false
    p.step()
    expect(p.soldier('S1')).toMatchObject({ seen: 0, order: { at: [0, 0, 0] } })
    p.step()
    // The corporal still sees him: only this soldier leaves him, and is sent again.
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.idle, target: null, flagged: true })
    expect(p.corporal.targets.length).toBe(1)
    p.step()
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.going, target: 'A' })
  })

  it('the corporal alone: both voices at once, state 0x11, and he goes after him himself', () => {
    const p = patrol([[0, 0]])
    p.see(['C'], ['A', 300, 0])
    expect(p.step().filter((l) => /AL|AT/.test(l))).toEqual(['C ALTO', 'C ATAK'])
    expect(p.corporal.state).toBe(SQUAD_STATE.killing)
    expect(p.units[0]!.gun).toMatchObject({ mode: GUN_MODE.fire, target: 'A' })
    p.see([])
    expect(p.step()).toContain('C to 300,0 straight at 3')
    expect(p.units[0]!.gun!.mode).toBe(GUN_MODE.none)
    // From the third tick unseen, with the searcher; there, he gives him up.
    expect(p.step()).toContain('C to 300,0 at 3')
    p.units[0]!.x = 295
    p.step()
    expect(p.corporal.targets).toEqual([])
    p.step()
    expect(p.corporal.state).toBe(SQUAD_STATE.gather)
  })

  it('goes on with the ones left when a soldier dies, and stands when the corporal does', () => {
    const p = patrol(two)
    p.see(['C', 'S1', 'S2'], ['A', 300, 0])
    p.step(4)
    const dead = { phase: 'dying', ticks: 0, sequence: '', at: [0, 0, 0] }
    Object.assign(p.units[1]!, { death: dead })
    p.see(['C', 'S2'], ['A', 300, 0])
    p.step(2)
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.conflict, order: ['S2'] })
    expect(p.soldier('S2').mode).toBe(SOLDIER_MODE.firing)
    Object.assign(p.units[0]!, { death: dead })
    p.step(2)
    expect(p.corporal.targets).toEqual([])
    expect(p.soldier('S2')).toMatchObject({ mode: SOLDIER_MODE.idle, target: null })
    expect(p.units[2]!.gun!.mode).toBe(GUN_MODE.none)
  })
})
