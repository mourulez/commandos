import { describe, expect, it } from 'vitest'

import { BRAIN_EVENT, BRAIN_STATE, createBrain, LEAVE_SPEED, RETURN_SPEED } from '../brain'
import { addNoise, NOISE, startNoise, type Noise, type NoiseCode, type NoiseKind } from '../noise'
import { patrolRoute } from '../patrol'
import { visionCone } from '../vision'
import { KNIFE_IMPACT, type World } from '../world'
import { motorFailed } from '../world/walking/motor'
import { beret, run, sentry, until, world, worldOn } from './fixtures'

/** The effects played since the last call, by code. */
const sounds = (w: World) => w.takeSounds().map((s) => s.effect)

/** A soldier with no weapon: it shouts and follows, but does not fire. */
const unarmed = (id: string, x: number, y = 150, extra = {}) =>
  sentry(id, x, y, { gun: null, ...extra })

/**
 * The same with an acPatrulla of one point, where it stands: MSGA_PATRULLA_GETNEXTPOINT answers
 * that point, its post.
 */
const posted = (id: string, x: number, y = 150, extra = {}) =>
  unarmed(id, x, y, {
    behaviour: patrolRoute({
      name: null,
      type: 'STOPPED',
      speed: 1.5,
      points: [{ position: [x, y, 0], angle: 0, wait: 0, speed: 1.5 }],
    }),
    ...extra,
  })

describe('the alert and ALTO', () => {
  it('a commando walking into the cone: event 7 and state 6 in that tick, ALTO, then 7', () => {
    // 830 from the soldier: out of its 800.
    const w = world([beret(20), unarmed('S', 850)])
    const s = w.unit('S')!
    run(w, 2)
    expect(s.brain!.state).toBe(BRAIN_STATE.patrolling)
    w.command({ type: 'moveTo', unit: 'A', x: 400, y: 150, run: false })
    const ticks = until(w, () => s.brain!.event === BRAIN_EVENT.enemy)
    expect(ticks).toBeLessThan(40)
    expect(s.brain!.state).toBe(BRAIN_STATE.turning)
    expect(sounds(w)).toEqual(['ALTO'])
    // Walking at 2.5 a tick: 2 · 2.5² = 12.
    expect(s.alert).toBe(12)
    run(w, 5)
    expect(s.brain!.state).toBe(BRAIN_STATE.withTarget)
    expect(s.brain!.attacking).toBe(true)
  })

  it('the alert goes up by trunc(2·d²) for every tick the enemy is seen moving, down 1 a tick', () => {
    // NERV 100: not alerted yet, so the commando is not hostile to it.
    const w = world([beret(310), unarmed('S', 850, 150, { brain: { kind: 'bap2', nerv: 100 } })])
    const s = w.unit('S')!
    run(w, 3)
    w.command({ type: 'moveTo', unit: 'A', x: 500, y: 150, run: false })
    // The commando speeds up: 2, 2.4, then 2.48 a tick (its simulator).
    w.step()
    w.step()
    const before = s.alert
    w.step()
    // One down, trunc(2 · 2.48²) = 12 up.
    expect(s.alert).toBe(before + 11)
    w.command({ type: 'stop', unit: 'A' })
    w.step()
    const still = s.alert
    run(w, 5)
    expect(s.alert).toBe(still - 5)
  })

  it('alerted, it makes its target hostile, and from then on starts from NERVIOSISMO·20', () => {
    const w = world([beret(310), unarmed('S', 850)])
    const s = w.unit('S')!
    run(w, 3)
    w.command({ type: 'moveTo', unit: 'A', x: 500, y: 150, run: false })
    run(w, 2)
    expect(w.unit('A')!.custody).toMatchObject({ mode: 3, owner: 'S' })
    w.step()
    // FUN_004dad00 sets it, then trunc(2 · 2.48²) = 12 up.
    expect(s.alert).toBe(20 + 12)
  })

  it('nearer than 50, NERVIOSISMO·20 at once', () => {
    const w = world([beret(810), unarmed('S', 850)])
    run(w, 2)
    // Every tick it sees it there.
    expect(w.unit('S')!.alert).toBe(20)
  })

  it('a commando standing at 300: one ALTO, CAFU, and no more ALTO', () => {
    const w = world([beret(550), unarmed('S', 850)])
    const s = w.unit('S')!
    run(w, 100)
    expect(sounds(w)).toEqual(['ALTO', 'CAFU'])
    expect(s.brain!.state).toBe(BRAIN_STATE.withTarget)
    expect(s.alert).toBe(0)
  })

  it('turns to the enemy; lost (dead), looks where it aimed, scans and goes back to its post', () => {
    const w = world([beret(420, 280), posted('S', 850)])
    const s = w.unit('S')!
    run(w, 12)
    const to = (Math.atan2(280 - 150, 420 - 850) * 180) / Math.PI
    expect(s.angle).toBeCloseTo(to, 6)
    // MSGA_FIJAR_VISTA on the commando: AcVigilar's head follows it.
    expect(s.watch!.fixed).toBe(true)
    expect(s.watch!.fixedOn).toBe('A')
    expect(s.watch!.lastPoint).toEqual([420, 280, 0])
    // Dead, it is no enemy: it goes to look where it last aimed, scans four sides starting at
    // the target's last angle (event 7), and walks back to its post and its angle.
    w.impact(w.unit('A')!, { type: 0, power: 1000, from: null })
    run(w, 3)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    expect(s.brain!.attacking).toBe(false)
    expect(s.watch!.fixed).toBe(false)
    until(w, () => s.brain!.state === BRAIN_STATE.scanFourSides, 400)
    run(w, 10)
    expect(s.angle).toBeCloseTo(to, 0)
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 800)
    run(w, 4)
    // Its post reached within 1, and a little past it as its simulator comes to rest.
    expect(Math.abs(s.x - 850)).toBeLessThan(3)
    expect(s.angle).toBe(180)
  })

  it('its patrol stops while it has an enemy, and walks on once back in calm', () => {
    const route = {
      name: null,
      type: 'PINGPONG' as const,
      speed: 1.5,
      points: [
        { position: [850, 150, 0] as [number, number, number], angle: 0, wait: 0, speed: 1.5 },
        { position: [700, 150, 0] as [number, number, number], angle: 0, wait: 0, speed: 1.5 },
      ],
    }
    const w = world([beret(300), unarmed('S', 850, 150, { behaviour: patrolRoute(route) })])
    const s = w.unit('S')!
    run(w, 3)
    expect(s.brain!.state).not.toBe(BRAIN_STATE.patrolling)
    expect(s.path).toEqual([])
    // Stopped: it comes to rest in a few ticks (its simulator), and stays.
    run(w, 10)
    const x = s.x
    run(w, 10)
    expect(s.x).toBe(x)
    expect(s.path).toEqual([])
    w.impact(w.unit('A')!, { type: 0, power: 1000, from: null })
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 1000)
    run(w, 3)
    expect(s.path.length).toBeGreaterThan(0)
    expect(s.patrolSpeed).toBeNull()
    // Hit, its alert goes to NERVIOSISMO·20: while above it, it walks at 2.5 (PATRULLA_SETVEL).
    w.impact(s, { type: 0, power: 1, from: null })
    w.step()
    expect(s.alert).toBe(19)
    expect(s.patrolSpeed).toBe(2.5)
    run(w, 19)
    expect(s.patrolSpeed).toBeNull()
  })

  it('takes NERVIOSISMO at least 1', () => {
    expect(createBrain({ kind: 'bap2', nerv: 0 }, null).nerv).toBe(1)
    expect(createBrain({ kind: 'bap2', nerv: 20 }, null).nerv).toBe(20)
  })
})

describe('bodies and footprints', () => {
  it('a soldier sees another die: VMUE, goes to look, scans four sides, ALRM, and back', () => {
    const w = world([posted('S', 850), unarmed('T', 450, 150, { angle: 0 })])
    const s = w.unit('S')!
    run(w, 3)
    w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
    w.step()
    expect(sounds(w)).toContain('VMUE')
    expect(s.brain!.event).toBe(BRAIN_EVENT.body)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    // MSGO_VISTA_ZOOMIN(400 + 30): no less than the base range, the opening worked out from it.
    expect(s.vision!.zoomed).toBe(true)
    expect(s.vision!.range).toBe(800)
    expect(s.vision!.aperture).toBeCloseTo((70 * 800) / 800.1, 4)
    // MSGA_SET_ANGULO_BARRIDO(30) walking, MSGA_RESTAURAR_ANGULO_BARRIDO when it gets there.
    expect(s.watch!.sweepOverride).toBe(30)
    const ticks = until(w, () => s.brain!.state === BRAIN_STATE.scanFourSides)
    expect(s.watch!.sweepOverride).toBeNull()
    expect(Math.hypot(s.x - 450, s.y - 150)).toBeLessThan(3)
    expect(ticks).toBeGreaterThan(100)
    const facing = s.angle
    run(w, 30)
    expect(s.angle).toBe(facing)
    run(w, 30)
    // Then behind it.
    run(w, 6)
    expect((((s.angle - facing) % 360) + 360) % 360).toBeCloseTo(180, 6)
    until(w, () => s.brain!.state !== BRAIN_STATE.scanFourSides)
    expect(sounds(w)).toContain('ALRM')
    expect(s.brain!.state).toBe(BRAIN_STATE.backToPatrol)
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 600)
    expect(Math.hypot(s.x - 850, s.y - 150)).toBeLessThan(3)
    expect(s.vision!.range).toBe(800)
    run(w, 5)
    expect(s.angle).toBe(180)
    // Only the first body counts: it does not go again.
    run(w, 20)
    expect(s.brain!.state).toBe(BRAIN_STATE.patrolling)
  })

  it('a failure of the motor ends its walk: to the body, as if there; back, it sets out again', () => {
    const w = world([posted('S', 850), unarmed('T', 450, 150, { angle: 0 })])
    const s = w.unit('S')!
    run(w, 3)
    w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
    run(w, 40)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    motorFailed(s, 'unreachable')
    w.step()
    expect(s.brain).toMatchObject({ state: BRAIN_STATE.scanFourSides, blocked: false })
    until(w, () => s.brain!.state === BRAIN_STATE.backToPatrol, 1200)
    run(w, 5)
    motorFailed(s, 'crisis')
    run(w, 5)
    expect(s.brain!.state).toBe(BRAIN_STATE.backToPatrol)
    expect(s.path.length).toBeGreaterThan(0)
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 600)
    expect(Math.hypot(s.x - 850, s.y - 150)).toBeLessThan(3)
  })

  it('in calm, a failure of the motor turns its patrol round', () => {
    const w = world([posted('S', 850)])
    const s = w.unit('S')!
    const inverted: string[] = []
    Object.assign(s, { behaviour: { memory: null, tick() {}, invert: () => inverted.push(s.id) } })
    run(w, 3)
    motorFailed(s, 'unreachable')
    run(w, 3)
    expect(inverted).toEqual(['S'])
  })

  it('goes back to its post from a body lying on the edge between two sectors', () => {
    // (400, 280) is on the edge x = 400 between two sectors of the fixture, and the funnel's
    // corner of the way back lies on that same edge.
    const w = world([beret(400, 280), posted('S', 850)])
    const s = w.unit('S')!
    run(w, 12)
    w.impact(w.unit('A')!, { ...KNIFE_IMPACT, from: null })
    until(w, () => s.brain!.state === BRAIN_STATE.backToPatrol, 1200)
    expect(Math.hypot(s.x - 400, s.y - 280)).toBeLessThan(3)
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 600)
    expect(Math.hypot(s.x - 850, s.y - 150)).toBeLessThan(3)
  })

  it('does not see a body carried on the back', () => {
    const w = world([unarmed('S', 850), unarmed('T', 450, 150, { angle: 0 })])
    run(w, 2)
    const t = w.unit('T')!
    w.impact(t, { ...KNIFE_IMPACT, from: null })
    t.holder = 'nobody'
    run(w, 3)
    expect(w.unit('S')!.brain!.event).toBe(BRAIN_EVENT.none)
    expect(w.sightTargets().some((e) => e.id === 'T')).toBe(false)
  })

  it('an enemy seen on the way to the body wins (event 7 over 3)', () => {
    const w = world([beret(20, 280), unarmed('S', 850), unarmed('T', 450, 150, { angle: 0 })])
    const s = w.unit('S')!
    run(w, 3)
    w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
    run(w, 3)
    expect(s.brain!.event).toBe(BRAIN_EVENT.body)
    // On its way, the commando comes within its range.
    until(w, () => s.brain!.event === BRAIN_EVENT.enemy)
    expect(s.brain!.state).toBe(BRAIN_STATE.turning)
  })

  it('goes to a footprint in the near zone, and not to one farther', () => {
    const near = world([beret(20, 20), unarmed('S', 850)], [], () => 2)
    near.trail.push({
      id: 'P1',
      owner: 'A',
      x: 850 - 0.4 * 800,
      y: 150,
      z: 0,
      sector: -1,
      angle: 0,
      n: 1,
      life: 500,
    })
    run(near, 3)
    expect(near.unit('S')!.brain!.event).toBe(BRAIN_EVENT.footprint)
    expect(near.unit('S')!.brain!.state).toBe(BRAIN_STATE.scanWalking)
    const far = world([beret(20, 20), unarmed('S', 850)], [], () => 2)
    far.trail.push({ ...near.trail[0]!, x: 850 - 0.6 * 800, life: 500 })
    run(far, 3)
    expect(far.unit('S')!.brain!.event).toBe(BRAIN_EVENT.none)
  })
  it('goes back to the point its patrol walks to (MSGA_PATRULLA_GETNEXTPOINT)', () => {
    const route = {
      name: null,
      type: 'PINGPONG' as const,
      speed: 1.5,
      points: [
        { position: [850, 150, 0] as [number, number, number], angle: 0, wait: 0, speed: 1.5 },
        { position: [700, 150, 0] as [number, number, number], angle: 0, wait: 0, speed: 1.5 },
      ],
    }
    const w = world([
      unarmed('S', 850, 150, { behaviour: patrolRoute(route) }),
      unarmed('T', 450, 150, { angle: 0 }),
    ])
    const s = w.unit('S')!
    run(w, 20)
    expect(s.x).toBeGreaterThan(800)
    w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
    until(w, () => s.brain!.state === BRAIN_STATE.backToPatrol, 1500)
    expect(s.brain!.returnPoint).toEqual([700, 150, 0])
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 800)
    expect(Math.hypot(s.x - 700, s.y - 150)).toBeLessThan(3)
  })

  it('without a patrol to answer, AcBap2 goes back to (0, 0, 0); AcBanpe2 to its home', () => {
    const lone = world([unarmed('S', 850), unarmed('T', 450, 150, { angle: 0 })])
    const banpe = world([
      unarmed('S', 850, 150, { brain: { kind: 'banpe2', nerv: 1 } }),
      unarmed('T', 450, 150, { angle: 0 }),
    ])
    for (const w of [lone, banpe]) {
      run(w, 3)
      w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
      until(w, () => w.unit('S')!.brain!.state === BRAIN_STATE.backToPatrol, 1500)
    }
    expect(lone.unit('S')!.brain!.returnPoint).toEqual([0, 0, 0])
    expect(banpe.unit('S')!.brain!.returnPoint).toEqual([850, 150, 0])
    const s = banpe.unit('S')!
    until(banpe, () => s.brain!.state === BRAIN_STATE.patrolling, 800)
    expect(Math.hypot(s.x - 850, s.y - 150)).toBeLessThan(3)
  })

  it('at a footprint, goes on 50 further the way its owner faced, once, then the four sides', () => {
    // The commando behind it, out of its sight.
    const w = world([beret(990, 290), posted('S', 850)], [], () => 2)
    w.trail.push({
      id: 'P1',
      owner: 'A',
      x: 600,
      y: 150,
      z: 0,
      sector: -1,
      angle: 160,
      n: 1,
      life: 30,
    })
    const s = w.unit('S')!
    run(w, 3)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    until(w, () => s.brain!.extended, 400)
    expect(Math.hypot(s.x - 600, s.y - 150)).toBeLessThan(3)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    const rad = (160 * Math.PI) / 180
    const [x, y] = [s.x + 50 * Math.cos(rad), s.y + 50 * Math.sin(rad)]
    until(w, () => s.brain!.state === BRAIN_STATE.scanFourSides, 200)
    expect(Math.hypot(s.x - x, s.y - y)).toBeLessThan(3)
  })

  it('scanning on snow, goes after a pending footprint of the last enemy it saw', () => {
    const w = world([beret(420, 230), posted('S', 850)], [], () => 2)
    const s = w.unit('S')!
    run(w, 12)
    w.impact(w.unit('A')!, { type: 0, power: 1000, from: null })
    until(w, () => s.brain!.state === BRAIN_STATE.scanFourSides, 400)
    expect(s.brain!.lastEnemy).toBe('A')
    // Seen with the enemy's event (7) on its mind, it is kept for later; on snow, it goes. (Where
    // its head looks: the fixed view left it turned.)
    const rad = (visionCone(s, s.vision!).angle * Math.PI) / 180
    w.trail.push({
      id: 'P9',
      owner: 'A',
      x: s.x + 40 * Math.cos(rad),
      y: s.y + 40 * Math.sin(rad),
      z: 0,
      sector: -1,
      angle: 0,
      n: 9,
      life: 100,
    })
    w.step()
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    expect(s.brain!.event).toBe(BRAIN_EVENT.footprint)
    expect(s.brain!.pending).toBeNull()
  })
})

describe('the sentry (AcBanpe2, FUN_004de720)', () => {
  it('every 70 ticks, walks back home if farther than 5 and faces its angle', () => {
    const w = world([unarmed('S', 850, 150, { brain: { kind: 'banpe2', nerv: 1 } })])
    const s = w.unit('S')!
    run(w, 3)
    s.x = 820
    s.angle = 90
    run(w, 60)
    expect([s.x, s.angle]).toEqual([820, 90])
    run(w, 200)
    expect(Math.hypot(s.x - 850, s.y - 150)).toBeLessThan(3)
    expect(s.angle).toBe(180)
  })
})

describe('AcBap (BAP1, BANPE1)', () => {
  const bap1 = (id: string, x: number, y = 150, extra = {}) =>
    unarmed(id, x, y, { brain: { kind: 'bap1', nerv: 1 }, ...extra })

  it('sees another die: VMUE, scans where it is facing it, ALRM, half a turn and calm', () => {
    const w = world([bap1('S', 850), unarmed('T', 450, 250, { angle: 0 })])
    const s = w.unit('S')!
    run(w, 3)
    w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
    w.step()
    expect(sounds(w)).toContain('VMUE')
    expect(s.brain!.event).toBe(BRAIN_EVENT.body)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanning)
    // MSGA_SET_ANGULO_BARRIDO(1), and it does not walk.
    expect(s.watch!.sweepOverride).toBe(1)
    run(w, 3)
    expect(s.path).toEqual([])
    expect(s.angle).toBeCloseTo((Math.atan2(250 - 150, 450 - 850) * 180) / Math.PI, 6)
    // 100 ticks, then MSGA_RESTAURAR_ANGULO_BARRIDO, ALRM and state 9, 100 more.
    until(w, () => s.brain!.state === BRAIN_STATE.scanHalfTurn, 120)
    expect(sounds(w)).toContain('ALRM')
    expect(s.watch!.sweepOverride).toBeNull()
    expect(s.brain!.event).toBe(BRAIN_EVENT.body)
    expect(until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 120)).toBe(100)
    expect(s.brain!.event).toBe(BRAIN_EVENT.none)
    run(w, 5)
    expect(s.angle).toBe(180)
    expect(Math.round(s.x)).toBe(850)
  })

  it('a footprint: its head follows it 25 ticks, the body turns to it, 100 more, and calm', () => {
    const w = world([beret(20, 20), bap1('S', 850)], [], () => 2)
    w.trail.push({
      id: 'P1',
      owner: 'A',
      x: 600,
      y: 250,
      z: 0,
      sector: -1,
      angle: 0,
      n: 1,
      life: 40,
    })
    const s = w.unit('S')!
    run(w, 2)
    expect(s.brain!.event).toBe(BRAIN_EVENT.footprint)
    expect(s.brain!.state).toBe(BRAIN_STATE.seekingFootprints)
    const to = (Math.atan2(250 - 150, 600 - 850) * 180) / Math.PI
    // AcVigilar lets the footprint through only while it is new to its table, so the head
    // follows it 25 ticks from when the brain took it.
    run(w, 26)
    expect(s.angle).toBeCloseTo(to, 6)
    expect(s.path).toEqual([])
    expect(s.brain!.state).toBe(BRAIN_STATE.seekingFootprints)
    until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 120)
    run(w, 5)
    expect(s.angle).toBe(180)
  })
})

describe('what it hears (FUN_004dd910, FUN_004dafe0)', () => {
  const { danger, attention, ambient } = NOISE
  const noise = (
    kind: NoiseKind,
    code: NoiseCode,
    x: number,
    y = 150,
    by = 'nobody there',
  ): Noise => ({ kind, code, by, at: [x, y, 0], sector: -1 })
  const make = (w: World, ...of: Parameters<typeof noise>) => addNoise(w.noises, noise(...of))

  /** AcBap2 with an ear, looking east: away from everything. */
  const bap2 = (id: string, x: number, y = 150, extra = {}) =>
    posted(id, x, y, { angle: 0, ears: true, ...extra })
  const bap1 = (id: string, x: number, y = 150, extra = {}) =>
    unarmed(id, x, y, { angle: 0, ears: true, brain: { kind: 'bap1', nerv: 1 }, ...extra })
  /** One soldier who has settled. */
  function alone(unit = bap2('S', 600)) {
    const w = world([unit])
    run(w, 3)
    const s = w.unit('S')!
    expect(s.brain!.state).toBe(BRAIN_STATE.patrolling)
    return { w, s, b: s.brain! }
  }
  /** Shown an enemy that stands still, 300 ahead: in state 7, not firing. */
  function aiming(extra = {}) {
    const w = world([beret(900), bap2('S', 600, 150, extra)])
    const s = w.unit('S')!
    until(w, () => s.brain!.state === BRAIN_STATE.withTarget)
    until(w, () => s.alert === 0)
    return { w, s, b: s.brain! }
  }

  it('AcBap2, a danger in calm: runs to it, scans four sides and walks back to its post', () => {
    const { w, s, b } = alone()
    make(w, danger, 'PIPA', 200)
    w.step()
    // Heard in this tick; its brain takes it in the next one.
    expect(b.state).toBe(BRAIN_STATE.patrolling)
    w.step()
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanWalking, BRAIN_EVENT.sound])
    expect(b.noise).toEqual({ x: 200, y: 150, z: 0, sector: -1 })
    // Not the alert: only with an enemy.
    expect(s.alert).toBe(0)
    run(w, 20)
    expect(s.stepDistance).toBeCloseTo(LEAVE_SPEED, 2)
    expect(s.sequence).toBe('CORRE')
    until(w, () => b.state === BRAIN_STATE.scanFourSides)
    expect(Math.hypot(s.x - 200, s.y - 150)).toBeLessThan(4)
    until(w, () => b.state === BRAIN_STATE.backToPatrol)
    expect(b.pendingNoise).toBeNull()
    run(w, 20)
    expect(s.stepDistance).toBeCloseTo(RETURN_SPEED, 2)
    expect(s.sequence).toBe('ANDAR')
    until(w, () => b.state === BRAIN_STATE.patrolling)
    expect(Math.hypot(s.x - 600, s.y - 150)).toBeLessThan(3)
  })

  it('AcBap, a danger in calm: turns to it, scans 100 ticks from where it stands, and calm', () => {
    const { w, s, b } = alone(bap1('S', 600))
    make(w, danger, 'PIPA', 400, 250)
    run(w, 2)
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanning, BRAIN_EVENT.sound])
    run(w, 10)
    expect(s.angle).toBeCloseTo((Math.atan2(100, -200) * 180) / Math.PI, 6)
    expect(s.path).toEqual([])
    expect(until(w, () => b.state === BRAIN_STATE.patrolling, 120)).toBe(90)
    expect(b.event).toBe(BRAIN_EVENT.none)
    run(w, 5)
    expect([Math.round(s.x), s.angle]).toEqual([600, 0])
  })

  it('takes a shout for attention the same way, and an ambient noise for nothing', () => {
    const { w, b } = alone()
    make(w, ambient, 'TNKS', 300)
    run(w, 3)
    expect([b.state, b.noise]).toEqual([BRAIN_STATE.patrolling, null])
    make(w, attention, 'DCOY', 400)
    run(w, 2)
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanWalking, BRAIN_EVENT.sound])
    // Only a danger is kept for later.
    expect(b.pendingNoise).toBeNull()
  })

  it('the two ticks a shot is heard for are one reaction', () => {
    const { w, b } = alone(bap1('S', 600))
    make(w, danger, 'PIPA', 400)
    run(w, 2)
    const { counter } = b
    w.step()
    expect(b.dangerHeard).toBe(false)
    expect(b.counter).toBe(counter - 1)
  })

  it('takes notice of a danger that lasts every 15 ticks, and of the last place it was at', () => {
    const { w, b } = alone()
    startNoise(w.lastingNoises, noise(danger, 'MET0', 300, 150))
    const taken: number[] = []
    for (let t = 0; t < 50; t++) {
      w.lastingNoises[0]!.at = [300, 150 + t, 0]
      w.step()
      if (b.dangerHeard) taken.push(t)
    }
    expect(taken).toEqual([1, 16, 31, 46])
    expect(b.noise!.y).toBe(150 + 45)
  })

  it('counts the waits of danger and attention apart: a danger wins over an attention', () => {
    const { w, b } = alone()
    make(w, attention, 'DCOY', 400)
    run(w, 4)
    expect(b.attentionWait).toBeGreaterThan(0)
    // Another attention is nothing to it: not in the wait, nor after it, already at one.
    make(w, attention, 'ALTO', 550)
    run(w, 30)
    expect(b.noise!.x).toBe(400)
    make(w, danger, 'FUSL', 700)
    run(w, 2)
    expect(b.noise!.x).toBe(700)
    expect(b.dangerWait).toBe(14)
  })

  it('goes for a noise in the middle of a body or a footprint (event 4 over 3 and 2)', () => {
    const w = world([bap2('S', 600, 150, { angle: 180 }), unarmed('T', 300, 150, { angle: 0 })])
    const { brain: b } = w.unit('S')!
    run(w, 3)
    w.impact(w.unit('T')!, { ...KNIFE_IMPACT, from: null })
    run(w, 5)
    expect([b!.event, b!.state]).toEqual([BRAIN_EVENT.body, BRAIN_STATE.scanWalking])
    make(w, danger, 'PIPA', 900)
    run(w, 2)
    expect([b!.event, b!.state]).toEqual([BRAIN_EVENT.sound, BRAIN_STATE.scanWalking])
    expect(b!.noise!.x).toBe(900)
  })

  it('stops smoking for it', () => {
    const { w, s, b } = alone()
    let stopped = 0
    Object.assign(b, { smoke: { start() {}, tick() {}, stop: () => stopped++ } })
    make(w, danger, 'PIPA', 200)
    run(w, 2)
    expect(b.state).toBe(BRAIN_STATE.scanWalking)
    expect(s.path).not.toEqual([])
    expect(stopped).toBe(1)
  })

  it('with an enemy it is not firing at, a danger is the alert to NERVIOSISMO·20, waiting or not', () => {
    const { w, s, b } = aiming({ gun: { weapon: 0, reload: 15 } })
    make(w, attention, 'ALTO', 620)
    run(w, 3)
    expect([b.state, s.alert]).toEqual([BRAIN_STATE.withTarget, 0])
    b.dangerWait = 10
    make(w, danger, 'FUSL', 620)
    run(w, 2)
    expect(b.state).toBe(BRAIN_STATE.shooting)
    expect(b.event).toBe(BRAIN_EVENT.enemy)
  })

  it('a danger heard while it has an enemy waits for the end of the four sides', () => {
    const { w, s, b } = aiming()
    make(w, danger, 'FUSL', 300)
    run(w, 3)
    expect(b.state).toBe(BRAIN_STATE.withTarget)
    expect(b.pendingNoise).toMatchObject({ x: 300 })
    w.impact(w.unit('A')!, { type: 0, power: 1000, from: null })
    until(w, () => b.state === BRAIN_STATE.scanFourSides)
    expect(b.pendingNoise).toMatchObject({ x: 300 })
    until(w, () => b.state !== BRAIN_STATE.scanFourSides)
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanWalking, BRAIN_EVENT.sound])
    expect(b.pendingNoise).toBeNull()
    until(w, () => b.state === BRAIN_STATE.scanFourSides)
    expect(Math.hypot(s.x - 300, s.y - 150)).toBeLessThan(4)
    until(w, () => b.state !== BRAIN_STATE.scanFourSides)
    expect(b.state).toBe(BRAIN_STATE.backToPatrol)
  })

  it('looking for the enemy it has lost, it hears a danger only once it scans', () => {
    const { w, b } = aiming()
    w.impact(w.unit('A')!, { type: 0, power: 1000, from: null })
    until(w, () => b.state === BRAIN_STATE.scanWalking)
    make(w, danger, 'PIPA', 300)
    run(w, 3)
    // Still walking to where the enemy was (event 7, not `+0xd8`).
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanWalking, BRAIN_EVENT.enemy])
    until(w, () => b.state === BRAIN_STATE.scanFourSides)
    make(w, danger, 'PIPA', 350)
    run(w, 2)
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanWalking, BRAIN_EVENT.sound])
    expect(b.noise!.x).toBe(350)
  })

  it('asks who made it where his target is, and goes there', () => {
    // T aims at the commando at 900; S, with its back to them, hears T's rifle.
    const w = world([beret(900), bap2('T', 600), bap2('S', 400, 150, { angle: 180 })])
    const [t, s] = [w.unit('T')!, w.unit('S')!]
    until(w, () => t.brain!.state === BRAIN_STATE.withTarget)
    run(w, 40)
    expect(s.brain!.state).toBe(BRAIN_STATE.patrolling)
    make(w, danger, 'FUSL', t.x, t.y, 'T')
    run(w, 2)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    expect(s.brain!.noise).toMatchObject({ x: 900, y: 150 })
    expect(s.brain!.noiseTarget).toBe(true)
  })

  it('does not ask for a ¿quién va?, nor gets an answer from who has no target', () => {
    const ask = (code: NoiseCode, dies: boolean) => {
      const w = world([beret(900), bap2('T', 600), bap2('S', 540, 150, { angle: 180 })])
      const [t, s] = [w.unit('T')!, w.unit('S')!]
      // So near, deaf to the real ¡alto! of T until all is quiet.
      s.heard = null
      until(w, () => t.brain!.state === BRAIN_STATE.withTarget)
      run(w, 40)
      s.heard = []
      if (dies) w.impact(t, { ...KNIFE_IMPACT, from: null })
      make(w, attention, code, t.x, t.y, 'T')
      run(w, 2)
      expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
      return [s.brain!.noiseBy, s.brain!.noise!.x, s.brain!.noiseTarget]
    }
    expect(ask('ALTO', false)).toEqual(['T', 900, true])
    expect(ask('QIEN', false)).toEqual([null, 600, false])
    expect(ask('ALTO', true)).toEqual(['T', 600, false])
  })

  it('touching who made it is getting there, unless it goes to his target', () => {
    const w = world([bap2('T', 300, 150, { ears: false }), bap2('S', 600)])
    const b = w.unit('S')!.brain!
    run(w, 3)
    make(w, danger, 'FUSL', 300, 150, 'T')
    until(w, () => b.state === BRAIN_STATE.scanFourSides)
    const [t, s] = [w.unit('T')!, w.unit('S')!]
    const apart = Math.hypot(s.x - t.x, s.y - t.y)
    expect(apart).toBeGreaterThan(t.radius)
    expect(apart).toBeLessThan(t.radius + s.radius + 2 * LEAVE_SPEED)
  })

  it('with no way there, scans where it stands, turned to it', () => {
    // No ground in the column at 300.
    const w = worldOn([bap2('S', 600)], (c) => (c === 3 ? null : {}))
    const s = w.unit('S')!
    run(w, 3)
    make(w, danger, 'PIPA', 150)
    run(w, 15)
    expect([s.brain!.state, s.brain!.event]).toEqual([BRAIN_STATE.scanning, BRAIN_EVENT.sound])
    expect(s.angle).toBe(180)
    until(w, () => s.brain!.state !== BRAIN_STATE.scanning, 120)
    expect(s.brain!.state).toBe(BRAIN_STATE.patrolling)
  })
})
