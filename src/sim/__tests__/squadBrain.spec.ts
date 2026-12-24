import { describe, expect, it } from 'vitest'

import type { EntityPatrolCombat } from '@/formats/entities'

import { CUSTODY } from '../custody'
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
import {
  arrests,
  custodyEnded,
  memberAttacking,
  soldierDied,
  soldierHurt,
  type SquadHost,
  stepSquad,
  succeed,
  wayOut,
} from '../squadBrain'
import { tickWalk, WALK_MODE, walkFailed } from '../walkOrder'
import { createWatch, type Point3 } from '../watch'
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
  home: null,
  exitPoints: [],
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
        path: [],
        route: null,
        death: null,
        gone: false,
        energy: { current: 100, max: 100 },
        behaviour: behaviours[i],
        gun: createGun({ weapon: 1, reload: 15 }, 1, { draw: 5, fire: 3 }),
        watch: createWatch({ sweep: 50, period: 50, elliptic: false }, id),
      }) as unknown as Unit,
  )
  const sights = new Map<string, SightTarget[]>()
  const log: string[] = []
  const hands = new Map<string, { mode: number; owner: string | null }>()
  /** Nothing is clear, and the searcher finds nothing. */
  let closed = false
  let blocked: number[] = []
  const host: SquadHost = {
    unit: (id) => units.find((u) => u.id === id),
    sees: (u) => sights.get(u.id) ?? [],
    stop: (u) => log.push(`${u.id} stops`),
    face: (u, angle) => {
      u.angle = angle % 360
    },
    goTo: (u, [x, y], speed) => log.push(`${u.id} to ${x},${y} at ${speed}`),
    search: () => null,
    pace: () => {},
    // Neither way to the points whose x is told (`block`).
    clear: (_, [x]) => !closed && !blocked.includes(x),
    reaches: (_, [x]) => !blocked.includes(x),
    vanish: (u) => {
      u.gone = true
    },
    custody: (id) => hands.get(id) ?? { mode: CUSTODY.normal, owner: null },
    // As the world's: who had him detained hears that he is free.
    setCustody: (id, mode, owner) => {
      const before = hands.get(id)
      hands.set(id, { mode, owner })
      if (before?.mode === CUSTODY.detained && mode !== CUSTODY.detained && before.owner)
        custodyEnded(squad, id, host)
    },
    follow: (id, { ref, across, along }) => log.push(`${id} behind ${ref} ${along}, ${across}`),
    sound: (u, effect) => log.push(`${u.id} ${effect}`),
  }
  const squad = behaviours[0]!.squad as Squad
  /**
   * Their AcpAndar's ticks, but the ones that keep their places (squad.spec.ts). They come before
   * the others in the tick (`World.step`): an order takes the motor in the next one.
   */
  const walkAll = () => {
    for (const u of units) {
      if (u.death || u.gone) continue
      const s = u.id === squad.corporal ? squad.memory : squad.soldiers.get(u.id)!
      if (s.kind === 'corporal' || s.mode !== SOLDIER_MODE.follow) tickWalk(s.walk, u, host)
    }
  }
  return {
    units,
    squad,
    host,
    hands,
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
    seeBody: (by: string, id: string, x: number, y: number) =>
      sights.set(by, [{ ...commando([id, x, y]), side: 1, flags: FL.DEAD | FL.DEAD_GERMAN }]),
    noWay: () => (closed = true),
    block: (...x: number[]) => (blocked = x),
    /** An impact that hurts it, or that kills it: the world falls it a tick later. */
    hurt: (id: string) => soldierHurt(squad, id, host),
    kill(id: string) {
      const u = units.find((it) => it.id === id)!
      soldierHurt(squad, id, host)
      u.death = { phase: 'falling', ticks: 0, sequence: '', at: [u.x, u.y, 0] }
      soldierDied(squad, id, host)
    },
    log,
    /** One tick; what was asked of the world in it. */
    step(ticks = 1) {
      log.length = 0
      for (let t = 0; t < ticks; t++) {
        walkAll()
        stepSquad(squad, host)
        succeed(squad, host)
      }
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
      walk: { speed: 2, follow: { ref: 'C', across: -20, along: 75 } },
    })
    expect(p.soldier('S2').walk.follow).toMatchObject({ ref: 'C', across: 20, along: 75 })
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
    expect(p.soldier('S1')).toMatchObject({ mode: SOLDIER_MODE.going, order: { fireNow: false } })
    // He does not see him: he runs there, at twice his speed.
    expect(p.step()).toContain('C to 300,0 at 3')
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
    sendPlace(p.squad, 'S1', 0, true, p.host)
    expect(s).toMatchObject({ mode: SOLDIER_MODE.follow, attacking: true })
    sendPlace(p.squad, 'S1', 0, true, p.host)
    expect(s.attacking).toBe(false)
  })

  it('in formation its eyes go to its reference with each order, and whenever it sees it', () => {
    const p = patrol(two)
    const watch = p.units[1]!.watch!
    sendPlace(p.squad, 'S1', 0, true, p.host)
    expect(watch).toMatchObject({ fixed: true, fixedOn: 'C', point: [0, 0, 0] })
    p.units[0]!.x = 5
    // Every order, and not only the first (FUN_00543dc0).
    watch.fixed = false
    sendPlace(p.squad, 'S1', 0, true, p.host)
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
    p.noWay()
    p.units[1]!.watch!.fixed = false
    p.step(2)
    // Straight, with nothing found, until its motor fails.
    expect(p.soldier('S1')).toMatchObject({ seen: 0, order: { at: [300, 0, 0] } })
    walkFailed(p.soldier('S1').walk, 'crisis')
    p.step()
    expect(p.soldier('S1').order!.at).toEqual([0, 0, 0])
    p.step()
    walkFailed(p.soldier('S1').walk, 'crisis')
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
    p.step()
    expect(p.units[0]!.gun!.mode).toBe(GUN_MODE.none)
    expect(p.step()).toContain('C to 300,0 at 3')
    // From the third tick unseen, he gives him up there.
    p.units[0]!.x = 295
    p.step()
    expect(p.corporal.targets).toEqual([])
    p.step()
    expect(p.corporal.state).toBe(SQUAD_STATE.gather)
  })

  it('goes on with the ones left when a soldier dies', () => {
    const p = patrol(two)
    p.see(['C', 'S1', 'S2'], ['A', 300, 0])
    p.step(4)
    p.kill('S1')
    p.see(['C', 'S2'], ['A', 300, 0])
    p.step(2)
    expect(p.corporal).toMatchObject({
      state: SQUAD_STATE.conflict,
      order: ['S2'],
      casualties: 1,
      targets: [{ id: 'A', mode: TARGET_MODE.attack }],
    })
    expect(p.soldier('S2').mode).toBe(SOLDIER_MODE.firing)
  })
})

describe('its prisoners (FUN_00550290)', () => {
  const two: [number, number][] = [
    [0, 0],
    [30, 20],
    [30, -20],
  ]
  /** The patrol with A among its targets, detained by its corporal. */
  const holding = (places = two) => {
    const p = patrol(places)
    p.corporal.targets.push({
      id: 'A',
      mode: TARGET_MODE.watched,
      at: [-30, 0, 0],
      by: [0, 0, 0],
      unseen: 0,
      changed: false,
    })
    p.hands.set('A', { mode: CUSTODY.detained, owner: 'C' })
    return p
  }

  it('one it detained: DETE and his place once, and there is no fight', () => {
    const p = holding()
    p.see(['S1'], ['A', -30, 0])
    expect(p.step().filter((l) => !l.endsWith('stops'))).toEqual(['C DETE', 'A behind C 30, 0'])
    expect(p.corporal.targets).toMatchObject([{ id: 'A', mode: TARGET_MODE.arrested }])
    expect(p.corporal.state).not.toBe(SQUAD_STATE.conflict)
    expect(p.step(5).filter((l) => l.includes('DETE') || l.startsWith('A '))).toEqual([])
  })

  it('another’s prisoner, new, is no target, nor one who stops being its own', () => {
    const p = patrol(two)
    p.hands.set('A', { mode: CUSTODY.detained, owner: 'OTHER' })
    p.see(['C'], ['A', 300, 0])
    p.step()
    expect(p.corporal.targets).toEqual([])
    const q = holding()
    q.hands.set('A', { mode: CUSTODY.detained, owner: 'OTHER' })
    q.see(['C'], ['A', 300, 0])
    expect(q.step()).not.toContain('C DETE')
    expect(q.corporal.targets).toEqual([])
    expect(q.hands.get('A')).toEqual({ mode: CUSTODY.detained, owner: 'OTHER' })
  })

  it('one it attacks is hostile, by it, until it forgets him', () => {
    const p = patrol(two)
    p.see(['C'], ['A', 300, 0])
    p.step(2)
    expect(p.hands.get('A')).toEqual({ mode: CUSTODY.hostile, owner: 'C' })
    p.seeDead('C', 'A')
    p.step()
    expect(p.hands.get('A')).toEqual({ mode: CUSTODY.normal, owner: null })
  })

  it('one free again and seen less than 5 ticks ago is attacked; if not, forgotten', () => {
    for (const [unseen, voice, left] of [
      [4, ['C ATAK'], 1],
      [5, [], 0],
    ] as const) {
      const p = holding()
      p.see(['S1'], ['A', -30, 0])
      p.step()
      p.corporal.targets[0]!.unseen = unseen
      p.log.length = 0
      p.host.setCustody('A', CUSTODY.normal, null)
      expect(p.log).toEqual(voice)
      expect(p.corporal.targets).toHaveLength(left)
      if (left) expect(p.corporal.targets[0]!.mode).toBe(TARGET_MODE.attack)
    }
  })

  it('goes for another commando with the prisoner behind: he is the last to be given soldiers', () => {
    const p = holding()
    p.see(['S1'], ['A', -30, 0])
    p.step()
    p.corporal.targets.push({ ...p.corporal.targets[0]!, id: 'B', mode: TARGET_MODE.attack })
    p.see(['S1'], ['A', -30, 0], ['B', 300, 0])
    p.step()
    expect(p.corporal.state).toBe(SQUAD_STATE.conflict)
    const [first, second] = ['S1', 'S2'].map((id) => p.soldier(id))
    expect([first!.target, second!.target].sort()).toEqual(['A', 'B'])
    const guard = [first!, second!].find((s) => s.target === 'A')!
    // Whoever is for the prisoner keeps his place of the start, 75 behind.
    expect(guard).toMatchObject({ mode: SOLDIER_MODE.follow, aiming: false })
    expect(guard.walk.follow).toMatchObject({ ref: 'C', along: 75 })
  })

  it('a soldier hurt: they attack the prisoner too, free by then (KILL_HOSTAGES)', () => {
    const p = holding()
    p.see(['S1'], ['A', -30, 0])
    p.step()
    p.log.length = 0
    p.hurt('S1')
    // One ATAK for the order and another because he is free (`custodyEnded`).
    expect(p.log).toEqual(['C ATAK', 'C ATAK'])
    expect(p.hands.get('A')).toEqual({ mode: CUSTODY.normal, owner: null })
    expect(p.corporal.targets[0]!.mode).toBe(TARGET_MODE.attack)
  })

  it('the corporal dead, they are his heir’s; with none, free', () => {
    const p = holding()
    p.see(['S1'], ['A', -30, 0])
    p.step()
    p.kill('C')
    p.step()
    expect(p.hands.get('A')).toEqual({ mode: CUSTODY.detained, owner: p.corporal.corporal })
    expect(p.corporal.corporal).not.toBe('C')
    const alone = holding([[0, 0]])
    alone.kill('C')
    alone.step()
    expect(alone.hands.get('A')).toEqual({ mode: CUSTODY.normal, owner: null })
  })
})

describe('the casualties (FUN_005511a0)', () => {
  const two: [number, number][] = [
    [0, 0],
    [30, 20],
    [30, -20],
  ]
  /** A patrol on its route, which is not walked here. */
  const calm = (places = two, combat: Partial<EntityPatrolCombat> = {}) => {
    const p = patrol(places, combat)
    Object.assign(p.corporal, { state: SQUAD_STATE.route, ticks: 5, legSpeed: 1.5 })
    return p
  }

  it('a soldier hurt in calm: the corporal turns once round in 80 ticks, and they gather', () => {
    const p = calm()
    p.hurt('S2')
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.looking, ticks: 0, casualties: 0 })
    p.step()
    expect(p.units[0]!.angle).toBe(4.5)
    // The marching places, for each of them.
    expect(p.soldier('S1').walk.follow).toMatchObject({ ref: 'C', across: -20, along: 30 })
    // Another one does not start it again.
    p.hurt('S1')
    p.step(78)
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.looking, ticks: 79 })
    p.step()
    expect(p.units[0]!.angle).toBe(0)
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.gather, ticks: 0 })
    expect(p.log).not.toContain('C ALRM')
  })

  it('nothing for the corporal hurt', () => {
    const p = calm()
    p.hurt('C')
    expect(p.corporal.state).toBe(SQUAD_STATE.route)
  })

  it('dead, the ones behind it move up a place', () => {
    const p = calm([...two, [60, 20], [60, -20]])
    p.kill('S2')
    p.step()
    expect(p.corporal).toMatchObject({
      state: SQUAD_STATE.looking,
      casualties: 1,
      order: ['S1', 'S3', 'S4'],
    })
    expect(p.soldier('S3').walk.follow).toMatchObject({ ref: 'C', across: 20 })
    expect(p.soldier('S4').walk.follow).toMatchObject({ ref: 'S1', across: 0 })
  })

  it('a patrol that arrests closes up, and does nothing else yet', () => {
    const p = calm(two, { nonstop: false, jail: 'CARCEL' })
    p.kill('S1')
    p.seeBody('S2', 'S1', 30, 20)
    expect(p.step(3)).toEqual([])
    expect(p.corporal).toMatchObject({ state: SQUAD_STATE.route, casualties: 1, order: ['S2'] })
  })

  describe('a body (FUN_005509c0)', () => {
    it('they go to it, whoever sees it says VMUE, and there he says ALRM and looks about', () => {
      const p = calm()
      p.seeBody('S1', 'B', 200, 0)
      const first = p.step()
      expect(first).toContain('S1 VMUE')
      expect(first).not.toContain('C ALRM')
      expect(p.corporal).toMatchObject({ state: SQUAD_STATE.going, speed: 1.25 })
      expect(p.step()).toContain('C to 200,0 at 2.5')
      expect(p.step(5).filter((l) => / [A-Z]{4}$/.test(l))).toEqual([])
      p.units[0]!.x = 191
      expect(p.step()).toContain('C ALRM')
      expect(p.corporal).toMatchObject({ state: SQUAD_STATE.looking, ticks: 0 })
      p.step(80)
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
      // Only the first one, in the whole mission.
      p.seeBody('S1', 'D', 0, 200)
      expect(p.step()).toEqual([])
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
    })

    it('with no way to it, he looks about where he is', () => {
      const p = calm()
      p.noWay()
      p.seeBody('C', 'B', 200, 0)
      expect(p.step()).toContain('C VMUE')
      // Straight, with nothing found, until his motor fails.
      p.step(3)
      expect(p.corporal.state).toBe(SQUAD_STATE.going)
      walkFailed(p.corporal.walk, 'crisis')
      expect(p.step()).toContain('C ALRM')
      expect(p.corporal.state).toBe(SQUAD_STATE.looking)
    })

    it('seen while he looks about: VMUE then, and ALRM when he is done', () => {
      const p = calm()
      p.kill('S1')
      p.step(10)
      p.seeBody('S2', 'S1', 30, 20)
      expect(p.step()).toContain('S2 VMUE')
      p.step(68)
      expect(p.corporal).toMatchObject({ state: SQUAD_STATE.looking, ticks: 79 })
      expect(p.step()).toContain('C ALRM')
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
    })

    it('in a conflict they do not go: VMUE, and ALRM when it is over', () => {
      const p = calm()
      p.see(['C'], ['A', 300, 0])
      p.step(3)
      p.seeBody('S1', 'B', 0, 200)
      expect(p.step()).toContain('S1 VMUE')
      expect(p.corporal).toMatchObject({ state: SQUAD_STATE.conflict, body: 1 })
      p.see([])
      p.seeDead('S1', 'A')
      expect(p.step()).toContain('C ALRM')
      expect(p.corporal).toMatchObject({ state: SQUAD_STATE.gather, body: 2 })
    })
  })

  describe('the corporal dies (FUN_0054c130)', () => {
    it('the first of the soldiers takes over, and the state goes on', () => {
      const p = calm()
      Object.assign(p.units[0]!.watch!, { clock: 33 })
      p.kill('C')
      expect(p.corporal.corporal).toBe('C')
      p.step()
      expect(p.squad.corporal).toBe('S1')
      expect(p.corporal).toMatchObject({
        state: SQUAD_STATE.route,
        ticks: 5,
        casualties: 1,
        order: ['S2'],
      })
      // The dead one's AcVigilar goes with it.
      expect(p.units[1]!.watch!.clock).toBe(33)
      expect(p.units[0]!.watch).toBeNull()
      expect(p.soldier('S2').flagged).toBe(true)
    })

    it('with more energy, another: 60 the first, 100 the second', () => {
      const p = calm()
      p.units[1]!.energy!.current = 60
      p.kill('C')
      p.step()
      expect(p.corporal).toMatchObject({ corporal: 'S2', order: ['S1'], casualties: 1 })
    })

    it('in a conflict, his targets go on, and the ones that fired go on firing', () => {
      const p = calm()
      p.see(['C', 'S1', 'S2'], ['A', 300, 0])
      p.step(4)
      for (const id of ['S1', 'S2']) expect(p.soldier(id).mode).toBe(SOLDIER_MODE.firing)
      p.kill('C')
      p.see(['S1', 'S2'], ['A', 300, 0])
      p.step()
      expect(p.corporal).toMatchObject({
        corporal: 'S1',
        state: SQUAD_STATE.conflict,
        targets: [{ id: 'A', mode: TARGET_MODE.attack }],
      })
      // His weapon goes away, and he takes it out again as the corporal; the other's stays out.
      expect(p.units[1]!.gun!.mode).toBe(GUN_MODE.none)
      expect(p.units[2]!.gun).toMatchObject({ mode: GUN_MODE.fire, target: 'A' })
      const next = p.step()
      expect(p.units[1]!.gun).toMatchObject({ mode: GUN_MODE.fire, target: 'A' })
      expect(p.soldier('S2').mode).toBe(SOLDIER_MODE.firing)
      expect(next.filter((l) => / A[LT]/.test(l))).toEqual([])
    })

    it('the marks of attacking: down with the second order in calm, and with his own weapon', () => {
      const p = calm()
      p.see(['C', 'S1', 'S2'], ['A', 300, 0])
      p.step(4)
      const marks = () => p.units.slice(1).map(memberAttacking)
      expect(marks()).toEqual([true, true])
      p.kill('C')
      p.step()
      // Nothing takes the successor's down at once (FUN_005eef40), nor the other's: it fires.
      expect(marks()).toEqual([true, true])
      p.see(['S1'], ['A', 300, 0])
      p.step()
      p.see([])
      p.seeDead('S1', 'A')
      p.step()
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
      expect(marks()).toEqual([false, true])
      sendPlace(p.squad, 'S2', 0, true, p.host)
      sendPlace(p.squad, 'S2', 0, true, p.host)
      expect(marks()).toEqual([false, false])
    })

    it('with nobody left, the targets are forgotten and the patrol is over', () => {
      const p = calm([[0, 0]])
      p.see(['C'], ['A', 300, 0])
      p.step()
      p.kill('C')
      p.see([])
      expect(p.step(3)).toEqual([])
      expect(p.corporal).toMatchObject({ corporal: 'C', targets: [] })
      expect(p.units[0]!.watch).toBeNull()
    })
  })

  describe('the last one (FUN_0054b6e0, FUN_00549f40)', () => {
    const exits: Point3[] = [
      [900, 0, 0],
      [-300, 0, 0],
      [0, 500, 0],
    ]

    it('after looking about, alone, he leaves by the nearest way out and is gone', () => {
      const p = calm(two, { exitPoints: exits })
      p.kill('S1')
      p.step(80)
      // With a soldier left he does not.
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
      p.kill('S2')
      expect(p.step(80)).not.toContain('C to -300,0 at 2.5')
      expect(p.corporal).toMatchObject({
        state: SQUAD_STATE.leaving,
        destination: [-300, 0, 0],
        casualties: 2,
        speed: 1.25,
      })
      expect(p.step()).toContain('C to -300,0 at 2.5')
      p.units[0]!.x = -291
      p.step()
      expect(p.units[0]!.gone).toBe(true)
      p.see(['C'], ['A', 300, 0])
      expect(p.step(5)).toEqual([])
    })

    it('without ways out, he goes on with the route', () => {
      const p = calm([two[0]!, two[1]!])
      p.kill('S1')
      p.step(80)
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
    })

    it('a way that closes: he goes on trying it while there is another, or gathers', () => {
      const p = calm([two[0]!, two[1]!], { exitPoints: exits })
      p.kill('S1')
      p.step(81)
      p.block(-300)
      walkFailed(p.corporal.walk, 'crisis')
      p.step()
      // He is in that state already, so that the new one does not reach his AcpAndar.
      expect(p.corporal).toMatchObject({
        state: SQUAD_STATE.leaving,
        destination: [0, 500, 0],
        walk: { mode: WALK_MODE.crisis, point: [-300, 0, 0] },
      })
      p.block(-300, 0, 900)
      p.step(11)
      expect(p.corporal.state).toBe(SQUAD_STATE.gather)
    })

    it('the nearest with a free way counts before a nearer one with a route', () => {
      const u = patrol([[0, 0]]).units[0]!
      const to = (clear: number[], reaches: number[]) =>
        wayOut(u, exits, {
          clear: (_, [x]) => clear.includes(x),
          reaches: (_, [x]) => reaches.includes(x),
        })
      expect(to([900, 0], [-300])).toEqual([0, 500, 0])
      expect(to([], [900, -300, 0])).toEqual([-300, 0, 0])
      expect(to([], [])).toBeNull()
    })
  })
})
