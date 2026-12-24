import { describe, expect, it } from 'vitest'

import {
  createCrew,
  CREW_STATE,
  crewLost,
  crewSees,
  stepCrew,
  type CrewHost,
  type CrewSeen,
} from '../patrolBoat'
import type { Vec3 } from '../shot'

/** The boat at the origin and what its crew tells the others. */
function host(moving = false) {
  const told: string[] = []
  const h: CrewHost & { told: string[] } = {
    x: 0,
    y: 0,
    moving,
    told,
    fixVision: (id, at: Vec3) => told.push(`vista ${id} ${at.join(',')}`),
    turretAim: (at: Vec3) => told.push(`torreta ${at.join(',')}`),
    stopMotor: (charisma) => told.push(`parar ${charisma}`),
    watchOn: () => told.push('vigilar'),
  }
  return h
}

const commando = (id: string, x: number, y: number, more: Partial<CrewSeen> = {}): CrewSeen => ({
  id,
  x,
  y,
  z: 0,
  height: 40,
  dead: false,
  detained: false,
  aboard: false,
  ...more,
})

describe('crewSees (MSGA_ENEMIGO_VISTO, FUN_004f7f80)', () => {
  it('takes the first one, aims at the top of him and fixes the vision on him', () => {
    const c = createCrew(400)
    const h = host()
    crewSees(c, commando('COMANDO', 300, 400), h)
    expect(c).toMatchObject({
      state: CREW_STATE.attacking,
      target: 'COMANDO',
      aim: [300, 400, 40],
      dist2: 500 ** 2,
    })
    expect(h.told).toEqual(['vista COMANDO 300,400,40'])
  })

  it('changes only to a nearer one than the target was when taken', () => {
    const c = createCrew(400)
    const h = host()
    crewSees(c, commando('COMANDO', 300, 0), h)
    crewSees(c, commando('MARINE', 400, 0), h)
    expect(c.target).toBe('COMANDO')
    crewSees(c, commando('MARINE', 200, 0), h)
    expect(c.target).toBe('MARINE')
  })

  it('takes its target again where it is now', () => {
    const c = createCrew(400)
    const h = host()
    crewSees(c, commando('COMANDO', 300, 0), h)
    crewSees(c, commando('COMANDO', 310, 0), h)
    expect(c.aim).toEqual([310, 0, 40])
    expect(c.dist2).toBe(310 ** 2)
  })

  it('does not take one detained, nor aim at its target once he is', () => {
    const c = createCrew(400)
    const h = host()
    crewSees(c, commando('MARINE', 100, 0, { detained: true }), h)
    expect(c.target).toBeNull()
    crewSees(c, commando('COMANDO', 300, 0), h)
    crewSees(c, commando('COMANDO', 310, 0, { detained: true }), h)
    expect(c.aim).toEqual([300, 0, 40])
  })

  it('does not take one in the raft nor a dead one; its target dead, it is lost', () => {
    const c = createCrew(400)
    const h = host()
    crewSees(c, commando('MARINE', 100, 0, { aboard: true }), h)
    crewSees(c, commando('ZAPADOR', 100, 0, { dead: true }), h)
    expect(c.target).toBeNull()
    crewSees(c, commando('COMANDO', 300, 0), h)
    crewSees(c, commando('COMANDO', 300, 0, { dead: true }), h)
    expect(c.state).toBe(CREW_STATE.lost)
  })
})

describe('stepCrew (FUN_004f8050)', () => {
  it('attacking: tells the turret where to aim every tick', () => {
    const c = createCrew(400)
    const h = host()
    crewSees(c, commando('COMANDO', 300, 0), h)
    h.told.length = 0
    stepCrew(c, h)
    stepCrew(c, h)
    expect(h.told).toEqual(['torreta 300,0,40', 'torreta 300,0,40'])
    expect(c.paused).toBe(false)
  })

  it('under way: stops the motor with its charisma and pauses the patrol', () => {
    const c = createCrew(400)
    const h = host(true)
    crewSees(c, commando('COMANDO', 300, 0), h)
    h.told.length = 0
    stepCrew(c, h)
    expect(h.told).toEqual(['torreta 300,0,40', 'parar 400'])
    expect(c.paused).toBe(true)
  })

  it('lost (MSGA_ENEMIGO_PERDIDODEVISTA): the vision goes round again, unpaused, calm', () => {
    const c = createCrew(400)
    const h = host(true)
    crewSees(c, commando('COMANDO', 300, 0), h)
    stepCrew(c, h)
    crewLost(c)
    h.told.length = 0
    stepCrew(c, h)
    expect(h.told).toEqual(['vigilar'])
    expect(c).toMatchObject({ state: CREW_STATE.calm, target: null, paused: false })
    stepCrew(c, h)
    expect(h.told).toEqual(['vigilar'])
  })
})
