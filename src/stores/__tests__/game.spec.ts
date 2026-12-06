import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { bus, type UnitStatus } from '@/bridge/bus'
import { useGameStore } from '../game'
import { useUiStore } from '../ui'

describe('game store', () => {
  const sent: string[] = []

  beforeEach(() => {
    setActivePinia(createPinia())
    sent.length = 0
    bus.on('*', (type, payload) => sent.push(`${String(type)} ${JSON.stringify(payload ?? null)}`))
  })

  afterEach(() => {
    bus.all.clear()
  })

  it('asks the engine to crawl or stand up, and to change the simulation speed', () => {
    const game = useGameStore()
    game.toggleCrouched()
    game.setSimSpeed(4)
    game.step()
    game.toggleCrouched()
    expect(sent).toEqual([
      'ui:crouch {"crouched":true}',
      'ui:sim-speed {"multiplier":4}',
      'ui:sim-step null',
      'ui:crouch {"crouched":false}',
    ])
    expect(game.crouched).toBe(false)
    expect(game.simSpeed).toBe(4)
  })

  it('re-sends its state, and the pause, when a new engine is ready', () => {
    const game = useGameStore()
    const ui = useUiStore()
    game.setSimSpeed(2)
    ui.pause()
    sent.length = 0

    bus.emit('engine:ready')
    expect(sent).toContain('ui:sim-speed {"multiplier":2}')
    expect(sent).toContain('ui:pause null')
  })

  it("takes the posture from the engine: a new engine's commandos stand", () => {
    const game = useGameStore()
    game.setCrouched(true)
    sent.length = 0
    bus.emit('engine:ready')
    expect(game.crouched).toBe(false)
    expect(sent.some((e) => e.startsWith('ui:crouch'))).toBe(false)
  })

  it('keeps the last status the engine reports', () => {
    const game = useGameStore()
    const status: UnitStatus = {
      token: 'COMANDO',
      mode: 'run',
      moving: true,
      crouched: false,
      tick: 12,
      paused: false,
      ticksPerSecond: 20,
      speed: 120,
      position: [1, 2, 0],
      sector: 3,
      sectorType: 'ground',
      routeSectors: 4,
    }
    bus.emit('engine:unit-status', status)
    expect(game.unit).toEqual(status)
    bus.emit('engine:unit-status', { ...status, crouched: true })
    expect(game.crouched).toBe(true)
  })
})
