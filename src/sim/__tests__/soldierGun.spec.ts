import { describe, expect, it } from 'vitest'

import { BRAIN_EVENT, BRAIN_STATE } from '../brain'
import { buildNavMesh } from '../nav/navMesh'
import { ObstacleField } from '../nav/obstacles'
import { gridSec } from '../nav/__tests__/fixtures'
import { aimShot, RIFLE_SHOT, type Vec3 } from '../shot'
import {
  createGun,
  fireOn,
  GUN_MODE,
  GUN_PHASE,
  stepGun,
  WEAPON,
  type GunHost,
} from '../soldierGun'
import type { World } from '../world'
import { beret, BERET, lines, run, sentry, until, world } from './fixtures'

/** A host that records what the gun asks for. */
function recorder() {
  const log: string[] = []
  const host: GunHost = {
    from: [0, 0, 29],
    pose: (name) => {
      if (name) log.push(`pose ${name}`)
    },
    aimPoint: () => [300, 0, 40],
    shoot: (_, target) => log.push(`shot ${target}`),
    burstSound: () => log.push('MET0'),
    bullet: (angle) => log.push(`bullet ${Math.round(angle)}`),
    hold: () => {},
  }
  return { log, host }
}

describe('AcDisparar', () => {
  it('draws, fires, and fires again after its reload plus rand() % 6', () => {
    const gun = createGun({ weapon: WEAPON.rifle, reload: 15 }, 1234, { draw: 2, fire: 6 })
    const { log, host } = recorder()
    fireOn(gun, 'A')
    stepGun(gun, host)
    expect(log).toEqual(['pose DESENFUNDAR'])
    expect(gun.phase).toBe(GUN_PHASE.drawn)
    // DESENFUNDAR lasts 2 ticks, then DISPARAR and the first shot in that tick.
    stepGun(gun, host)
    stepGun(gun, host)
    expect(log).toEqual(['pose DESENFUNDAR'])
    stepGun(gun, host)
    expect(log).toEqual(['pose DESENFUNDAR', 'pose DISPARAR', 'shot A'])
    const reload = gun.count
    expect(reload).toBeGreaterThanOrEqual(15)
    expect(reload).toBeLessThanOrEqual(20)
    for (let i = 0; i < reload - 1; i++) stepGun(gun, host)
    expect(log.filter((l) => l.startsWith('shot'))).toHaveLength(1)
    stepGun(gun, host)
    expect(log.filter((l) => l.startsWith('shot'))).toHaveLength(2)
  })

  it('the submachine gun: MET0 once a burst and a bullet every other tick across 40°', () => {
    const gun = createGun({ weapon: WEAPON.smg, reload: 5 }, 99, { draw: 0, fire: 6 })
    const { log, host } = recorder()
    fireOn(gun, 'A')
    for (let i = 0; i < 3; i++) stepGun(gun, host)
    expect(log.filter((l) => l === 'MET0')).toHaveLength(1)
    const count = gun.count
    for (let i = 0; i < count; i++) stepGun(gun, host)
    const bullets = log.filter((l) => l.startsWith('bullet')).map((l) => Number(l.split(' ')[1]))
    expect(bullets.length).toBeGreaterThan(1)
    // From 10° to the left of the target (at 0°), turning 40 / count each one.
    expect(bullets[0]).toBe(-10)
    expect(bullets.every((a, i) => i === 0 || a > bullets[i - 1]!)).toBe(true)
    expect(Math.max(...bullets)).toBeLessThanOrEqual(30)
  })

  it('a soldier that is not seeing its element misses where the line runs into a trunk', () => {
    const cells = Array.from({ length: 10 }, (_, c) => ({ c, r: 0 }))
    const mesh = buildNavMesh(gridSec(cells, 10, 1))
    const trunk = new ObstacleField([
      { x: 500, y: 50, z: 0, height: 60, polygon: null, radius: 10 },
    ])
    const from: Vec3 = [900, 50, 29]
    const to: Vec3 = [100, 50, 40]
    const blind = aimShot(mesh, trunk, RIFLE_SHOT, { id: 'S', sector: 9 }, from, to, 'A', false)
    expect(blind.hit).toBeNull()
    expect(blind.to[0]).toBeCloseTo(510, 0)
    expect(blind.missEffect).not.toBeNull()
    // Seeing it, no line and no range: it reaches it.
    const seeing = aimShot(mesh, trunk, RIFLE_SHOT, { id: 'S', sector: 9 }, from, to, 'A', true)
    expect(seeing.hit).toBe('A')
    expect(seeing.to).toEqual(to)
  })
})

/** The world's shots at `A` so far, from the energy it has lost. */
const lost = (w: World) => {
  const e = w.unit('A')!.energy!
  return e.max - e.current
}

describe('the soldiers fire', () => {
  it('from 7 to 0xf with the alert at NERVIOSISMO, draws and fires: 30 a shot, SD', () => {
    const w = world([beret(300), sentry('S', 850)])
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'A', x: 320, y: 150, run: false })
    until(w, () => s.brain!.state === BRAIN_STATE.shooting)
    expect(s.gun!.mode).toBe(GUN_MODE.fire)
    lines(w)
    until(w, () => lost(w) > 0, 30)
    expect(lost(w)).toBe(30)
    expect(lines(w)).toEqual(['SD'])
    expect(w.takeSounds().map((x) => x.effect)).toContain('FUSL')
    expect(w.flashes.some((f) => f.shooter === 'S' && f.muzzle === 'DISPARAR')).toBe(true)
    expect(s.pose?.name).toBe('DISPARAR')
    expect(s.path).toEqual([])
  })

  it('has no range but its vision: it hits at 790', () => {
    const w = world([beret(60), sentry('S', 850)])
    w.command({ type: 'moveTo', unit: 'A', x: 70, y: 150, run: false })
    until(w, () => lost(w) > 0, 80)
    expect(lost(w)).toBe(30)
  })

  it('four shots of 30 kill one of 100, and then it is no longer its target', () => {
    const sniper = { ...beret(300, 150, 'A', BERET), name: 'FRANCOT' }
    const w = world([sniper, sentry('S', 850)])
    const s = w.unit('S')!
    expect(w.unit('A')!.energy!.max).toBe(100)
    w.command({ type: 'moveTo', unit: 'A', x: 320, y: 150, run: false })
    until(w, () => w.unit('A')!.death !== null, 200)
    expect(w.unit('A')!.energy!.current).toBe(0)
    expect(lines(w)).toEqual(['MV', 'SD', 'SD', 'SD', 'DI'])
    w.takeSounds()
    run(w, 3)
    // A dead commando is no enemy: the target is lost (FUN_004dc030 → FUN_004e0d40). The weapon is
    // put away, it says QIEN and goes to look where it last aimed, with the event still 7.
    expect(s.brain!.state).toBe(BRAIN_STATE.scanWalking)
    expect(s.brain!.event).toBe(BRAIN_EVENT.enemy)
    expect(s.gun!.mode).toBe(GUN_MODE.none)
    expect(s.brain!.attacking).toBe(false)
    expect(w.takeSounds().map((x) => x.effect)).toContain('QIEN')
  })

  it('loses it out of sight: puts the weapon away, says QIEN, goes to look and sees it again', () => {
    const w = world([beret(400, 280), sentry('S', 850)])
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'A', x: 410, y: 280, run: false })
    until(w, () => s.brain!.state === BRAIN_STATE.shooting)
    // Crouched beyond half the range: out of sight.
    w.command({ type: 'crouch', unit: 'A', crouched: true })
    w.takeSounds()
    until(w, () => s.brain!.state === BRAIN_STATE.scanWalking, 20)
    expect(s.gun!.mode).toBe(GUN_MODE.none)
    expect(s.path.length).toBeGreaterThan(0)
    expect(w.takeSounds().map((x) => x.effect)).toContain('QIEN')
    // Walking to it, it comes within half the range: the evaluator (state 0xa) sees it again.
    until(w, () => s.brain!.state === BRAIN_STATE.turning, 200)
    expect(w.takeSounds().map((x) => x.effect)).toContain('ALTO')
  })

  it('is deterministic: two worlds alike fire alike', () => {
    const fire = () => {
      const w = world([beret(300), sentry('S', 850)])
      w.command({ type: 'moveTo', unit: 'A', x: 320, y: 150, run: false })
      const ticks: number[] = []
      for (let i = 0; i < 120; i++) {
        w.step()
        if (w.lastShot?.tick === w.tick - 1) ticks.push(w.lastShot.tick)
      }
      return ticks
    }
    const a = fire()
    expect(a.length).toBeGreaterThan(2)
    expect(fire()).toEqual(a)
  })

  it('the submachine gun hits with the dust of its bullets', () => {
    const w = world([beret(790), sentry('S', 850, 150, { gun: { weapon: WEAPON.smg, reload: 5 } })])
    w.command({ type: 'moveTo', unit: 'A', x: 780, y: 150, run: false })
    until(w, () => lost(w) > 0, 60)
    expect(lost(w) % 30).toBe(0)
    expect(lost(w)).toBeGreaterThan(0)
  })
})

describe('AcBap (BAP1, BANPE1) fires', () => {
  const bap1 = (id: string, x: number, y = 150) =>
    sentry(id, x, y, { brain: { kind: 'bap1', nerv: 1 } })

  it('loses it out of sight: fires 10 ticks where it aimed (0x10), QIEN, scans, and calm', () => {
    const w = world([beret(400, 280), bap1('S', 850)])
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'A', x: 410, y: 280, run: false })
    until(w, () => s.brain!.state === BRAIN_STATE.shooting)
    const aimed = s.brain!.lastTarget!
    w.command({ type: 'crouch', unit: 'A', crouched: true })
    w.takeSounds()
    until(w, () => s.brain!.state === BRAIN_STATE.shootingGround, 20)
    // MSGA_DISPARAR_SIN_OBJETIVO: at the point, with no element, from where it stands.
    expect(s.gun!.mode).toBe(GUN_MODE.fire)
    expect(s.gun!.target).toBeNull()
    expect(s.gun!.point).toEqual([aimed.x, aimed.y, aimed.z])
    expect(s.watch!.fixed).toBe(false)
    expect(s.path).toEqual([])
    const ticks = until(w, () => s.brain!.state !== BRAIN_STATE.shootingGround, 20)
    expect(ticks).toBe(10)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanning)
    expect(s.brain!.event).toBe(BRAIN_EVENT.enemy)
    expect(s.gun!.mode).toBe(GUN_MODE.none)
    expect(w.takeSounds().map((x) => x.effect)).toContain('QIEN')
    expect(until(w, () => s.brain!.state === BRAIN_STATE.patrolling, 200)).toBe(100)
    expect(s.path).toEqual([])
  })

  it('sees it dead (`+0x154`): puts the weapon away and scans where it is, with no QIEN', () => {
    const w = world([beret(300), bap1('S', 850)])
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'A', x: 320, y: 150, run: false })
    until(w, () => s.brain!.state === BRAIN_STATE.shooting)
    w.impact(w.unit('A')!, { type: 0, power: 1000, from: null })
    w.takeSounds()
    until(w, () => s.brain!.state !== BRAIN_STATE.shooting, 5)
    expect(s.brain!.state).toBe(BRAIN_STATE.scanning)
    expect(s.gun!.mode).toBe(GUN_MODE.none)
    expect(w.takeSounds().map((x) => x.effect)).not.toContain('QIEN')
  })
})
