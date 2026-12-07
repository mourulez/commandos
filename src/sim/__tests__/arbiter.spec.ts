import { describe, it, expect } from 'vitest'

import { CHARISMA, MotorArbiter, type MotorClaim } from '../arbiter'

const claim = (name: string, priority: number): MotorClaim => ({ name, priority })

describe('MotorArbiter', () => {
  it('gives the motor to a higher action, and the one it had waits', () => {
    const arbiter = new MotorArbiter()
    const walk = claim('auGoto', CHARISMA.player)
    const death = claim('acMuerte', CHARISMA.death)
    expect(arbiter.claim(walk)).toBe(true)
    expect(arbiter.claim(death)).toBe(true)
    expect(arbiter.owner).toBe(death)
    expect(arbiter.isWaiting(walk)).toBe(true)
  })

  it('makes a lower action wait until the owner lets go', () => {
    const arbiter = new MotorArbiter()
    const vehicle = claim('acUsaHab', CHARISMA.vehicle)
    const walk = claim('auGoto', CHARISMA.player)
    arbiter.claim(vehicle)
    expect(arbiter.claim(walk)).toBe(false)
    expect(arbiter.owner).toBe(vehicle)
    arbiter.release(vehicle)
    expect(arbiter.owner).toBe(walk)
  })

  it('lets an equal one take it: the newest player order wins', () => {
    const arbiter = new MotorArbiter()
    const walk = claim('auGoto', 200)
    const knife = claim('auAcuchillar', 200)
    arbiter.claim(walk)
    expect(arbiter.claim(knife)).toBe(true)
    arbiter.release(knife)
    expect(arbiter.owner).toBe(walk)
  })

  it('hands the motor to the highest waiting one, the first among equals', () => {
    const arbiter = new MotorArbiter()
    const death = claim('acMuerte', 999)
    const a = claim('a', 100)
    const b = claim('b', 200)
    const c = claim('c', 200)
    arbiter.claim(death)
    arbiter.claim(a)
    arbiter.claim(b)
    arbiter.claim(c)
    arbiter.release(death)
    expect(arbiter.owner).toBe(b)
    arbiter.release(b)
    expect(arbiter.owner).toBe(c)
  })

  it('forgets a waiting action that lets go, and an owner asking again keeps it', () => {
    const arbiter = new MotorArbiter()
    const high = claim('high', 300)
    const low = claim('low', 1)
    arbiter.claim(high)
    arbiter.claim(low)
    arbiter.release(low)
    expect(arbiter.isWaiting(low)).toBe(false)
    expect(arbiter.claim(high)).toBe(true)
    arbiter.release(high)
    expect(arbiter.owner).toBeNull()
  })
})
