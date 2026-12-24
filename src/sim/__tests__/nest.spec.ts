import { describe, expect, it } from 'vitest'

import {
  GUNNER,
  GUNNER_STATE,
  createGunner,
  gunnerHit,
  gunnerSees,
  stepGunner,
  type GunnerHost,
  type GunnerSeen,
} from '../gunner'
import {
  NEST_FLASH,
  NEST_STATE,
  createNest,
  nestAim,
  nestFire,
  stepNest,
  type NestHost,
  type NestParams,
} from '../nest'
import { firstAlong } from '../shot'
import type { Vec3 } from '../shot'

const PARAMS: NestParams = {
  charisma: 100,
  reload: 10,
  burst: 10,
  automatic: false,
  range: 600,
  turn: 180,
  bunker: false,
}

/** A nest at the origin facing `angle`, turned at once, recording what it does. */
function nestHost(angle: number, allied = false) {
  const log = {
    angle,
    sequences: [] as string[],
    flashes: [] as string[],
    sound: false,
    bullets: [] as Vec3[],
  }
  const host: NestHost = {
    x: 0,
    y: 0,
    z: 0,
    get angle() {
      return log.angle
    },
    allied,
    turn: (a) => {
      log.angle = a
    },
    sequence: (name) => log.sequences.push(name),
    flash: (name) => log.flashes.push(name),
    sound: (on) => {
      log.sound = on
    },
    bullet: (to) => log.bullets.push(to),
  }
  return { host, log }
}

describe('the machine-gun nest (ClassAcNidoMetralleta)', () => {
  it('turns to its aim, fires a burst of TAMANO_RAFAGA bullets one a tick, then reloads', () => {
    const n = createNest(PARAMS, { x: 0, y: 0, z: 0, angle: 0 })
    const { host, log } = nestHost(0)
    // Loaded only after TIEMPO_RECARGA ticks.
    for (let t = 0; t < PARAMS.reload; t++) stepNest(n, host)
    nestFire(n, [0, 200, 0])
    stepNest(n, host)
    expect(log.angle).toBeCloseTo(90)
    expect(n.state).toBe(NEST_STATE.turning)
    stepNest(n, host)
    expect(n.state).toBe(NEST_STATE.firing)
    expect(log.flashes).toEqual([NEST_FLASH.burst])
    expect(log.sound).toBe(true)
    expect(log.sequences[log.sequences.length - 1]).toBe('DISPARA')
    for (let t = 0; t < PARAMS.burst; t++) stepNest(n, host)
    expect(log.bullets).toHaveLength(PARAMS.burst)
    expect(log.bullets[0]![0]).toBeCloseTo(0)
    expect(log.bullets[0]![1]).toBeCloseTo(200)
    expect(log.flashes).toEqual([NEST_FLASH.burst, NEST_FLASH.tail])
    expect(n.state).toBe(NEST_STATE.still)
    expect(log.sound).toBe(false)
    expect(log.sequences[log.sequences.length - 1]).toBe('NODISPARA')
    expect(n.reloadCount).toBe(PARAMS.reload)
  })

  it('leads a moving element by (TAMANO_RAFAGA + 1) / 2 + 2 of its steps, not while it fires', () => {
    const n = createNest(PARAMS, { x: 0, y: 0, z: 0, angle: 0 })
    nestAim(n, [100, 0, 0], [2, 1, 0])
    expect(n.aim).toEqual([114, 7, 0])
    n.state = NEST_STATE.firing
    nestAim(n, [0, 0, 0], null)
    nestFire(n, [5, 5, 5])
    expect(n.aim).toEqual([114, 7, 0])
  })

  it("turns no farther than GIRO from its start, unless a commando is at it; an ally's bullets go no farther than RADIO_DE_ACCION", () => {
    const n = createNest({ ...PARAMS, turn: 60 }, { x: 0, y: 0, z: 0, angle: 0 })
    const german = nestHost(0)
    nestAim(n, [0, -100, 0], null)
    stepNest(n, german.host)
    expect(german.log.angle).toBe(-60)
    const ally = nestHost(0, true)
    nestAim(n, [-1000, 0, 0], null)
    stepNest(n, ally.host)
    expect(Math.abs(ally.log.angle)).toBeCloseTo(180)
    n.reloadCount = 0
    nestFire(n)
    stepNest(n, ally.host)
    stepNest(n, ally.host)
    expect(Math.hypot(ally.log.bullets[0]![0], ally.log.bullets[0]![1])).toBeCloseTo(600)
  })
})

/** A gunner at the origin in its nest facing east, recording what it asks. */
function gunnerHost(over: Partial<GunnerHost> = {}) {
  const log = {
    aims: 0,
    fires: 0,
    out: 0,
    in: 0,
    rifle: [] as (Vec3 | null)[],
    sounds: [] as string[],
  }
  const host: GunnerHost = {
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    inNest: true,
    nest: [0, 0, 0],
    targetState: () => ({ gone: false, hostile: false, moved: false }),
    aim: () => log.aims++,
    fire: () => log.fires++,
    turnNest: () => {},
    getOut: () => log.out++,
    getIn: () => log.in++,
    face: () => {},
    rifle: (p) => log.rifle.push(p),
    head: () => {},
    fixWatch: () => {},
    watchOn: () => {},
    sound: (code) => log.sounds.push(code),
    ...over,
  }
  return { host, log }
}

const enemy = (x: number, y: number, step: Vec3 = [0, 0, 0]): GunnerSeen => ({
  id: 'A',
  x,
  y,
  z: 0,
  kind: 'enemy',
  dying: false,
  detained: false,
  hostile: false,
  step,
})

describe('the gunner (ClassAcMetrallero)', () => {
  it('aims at a commando it sees and says ¡alto!; fires only once it moves or it is hit', () => {
    const g = createGunner('N', 180, 300)
    const { host, log } = gunnerHost()
    stepGunner(g, host)
    gunnerSees(g, [enemy(300, 0)], host)
    stepGunner(g, host)
    expect(g.state).toBe(GUNNER_STATE.aiming)
    expect(log.sounds).toEqual(['ALTO'])
    stepGunner(g, host)
    expect(log.aims).toBe(1)
    expect(log.fires).toBe(0)
    gunnerHit(g)
    gunnerSees(g, [enemy(300, 0)], host)
    stepGunner(g, host)
    expect(g.state).toBe(GUNNER_STATE.firing)
    expect(log.fires).toBe(1)
    // It keeps aiming for its 10 ticks, then calms down.
    for (let t = 0; t <= GUNNER.fireTicks; t++) stepGunner(g, host)
    expect(g.state).toBe(GUNNER_STATE.calm)
  })

  it('takes no notice of one detained, and fires at a hostile one standing still', () => {
    const g = createGunner('N', 180, 300)
    const { host, log } = gunnerHost()
    stepGunner(g, host)
    gunnerSees(g, [{ ...enemy(300, 0, [1, 0, 0]), detained: true }], host)
    expect(g).toMatchObject({ target: null, alerted: false })
    gunnerSees(g, [enemy(300, 0)], host)
    stepGunner(g, host)
    expect(g).toMatchObject({ state: GUNNER_STATE.aiming, alerted: false })
    stepGunner(g, { ...host, targetState: () => ({ gone: false, hostile: true, moved: false }) })
    expect(log.fires).toBe(1)
  })

  it('gets out to fire its rifle at a commando closer than 100, and back in once it is gone', () => {
    const g = createGunner('N', 180, 300)
    const { host, log } = gunnerHost()
    stepGunner(g, host)
    gunnerSees(g, [enemy(50, 0, [1, 0, 0])], host)
    stepGunner(g, host)
    stepGunner(g, host)
    expect(log.out).toBe(1)
    expect(g.state).toBe(GUNNER_STATE.out)
    stepGunner(g, { ...host, inNest: false })
    expect(g.state).toBe(GUNNER_STATE.outFiring)
    // Getting out stops the rifle (MSGA_DISPARAR_OFF), then it fires at where it aimed.
    expect(log.rifle).toEqual([null, [50, 0, 0]])
    for (let t = 0; t < 100 && log.in === 0; t++) stepGunner(g, { ...host, inNest: false })
    expect(log.rifle[log.rifle.length - 1]).toBeNull()
    expect(log.in).toBe(1)
    expect(g.state).toBe(GUNNER_STATE.calm)
  })

  it('cries ¡un muerto! once at a body, and ¡alarma! 20 ticks later', () => {
    const g = createGunner('N', 180, 300)
    const { host, log } = gunnerHost()
    gunnerSees(g, [{ ...enemy(200, 0), kind: 'body' }], host)
    for (let t = 0; t < 30; t++) stepGunner(g, host)
    expect(log.sounds).toEqual(['VMUE', 'ALRM'])
    // Where it says its target is, to who hears its shouts (MSGA_DONDE_ESTA_TU_OBJETIVO).
    expect(g.seen).toEqual([200, 0, 0])
  })

  it('leaves alone a commando out of its RANGOVISION', () => {
    const g = createGunner('N', 60, 300)
    const { host } = gunnerHost()
    stepGunner(g, host)
    gunnerSees(g, [enemy(-300, 0)], host)
    expect(g.target).toBeNull()
  })
})

describe('the line of a nest bullet (firstAlong)', () => {
  it('finds the nearest body the segment enters, within its height', () => {
    const bodies = [
      { id: 'far', x: 200, y: 0, z: 0, radius: 10, height: 30 },
      { id: 'near', x: 100, y: 3, z: 0, radius: 10, height: 30 },
      { id: 'high', x: 50, y: 0, z: 100, radius: 10, height: 30 },
    ]
    expect(firstAlong([0, 0, 10], [300, 0, 10], bodies)).toEqual({
      id: 'near',
      t: expect.closeTo(0.3, 1),
    })
    expect(firstAlong([0, 0, 10], [50, 50, 10], bodies)).toBeNull()
  })
})
