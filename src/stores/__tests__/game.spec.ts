import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import {
  bus,
  type MissionReport,
  type SimStatus,
  type UnitStatus,
  type WatchedReport,
} from '@/bridge/bus'
import { useGameStore } from '../game'
import { useUiStore } from '../ui'

const status: UnitStatus = {
  token: 'COMANDO',
  mode: 'run',
  moving: true,
  crouched: false,
  speed: 120,
  position: [1, 2, 0],
  sector: 3,
  sectorType: 'ground',
  routeSectors: 4,
  verb: { verb: 'CUCHILLO', target: [10, 20], targetUnit: null, tick: 11, outcome: 'pending' },
  carrying: null,
  weapon: null,
}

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

  it('asks the engine to change the simulation speed and to run one tick', () => {
    const game = useGameStore()
    game.setSimSpeed(4)
    game.step()
    expect(sent).toEqual(['ui:sim-speed {"multiplier":4}', 'ui:sim-step null'])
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
    bus.emit('engine:unit-status', { ...status, crouched: true })
    expect(game.crouched).toBe(true)
    sent.length = 0
    bus.emit('engine:ready')
    expect(game.crouched).toBe(false)
    expect(sent.some((e) => e.startsWith('ui:verb'))).toBe(false)
  })

  it('keeps the last status the engine reports', () => {
    const game = useGameStore()
    bus.emit('engine:unit-status', status)
    expect(game.unit).toEqual(status)
    bus.emit('engine:unit-status', { ...status, crouched: true })
    expect(game.crouched).toBe(true)
  })

  it('forgets the commando when none is selected, but keeps the posture', () => {
    const game = useGameStore()
    bus.emit('engine:unit-status', { ...status, crouched: true })
    bus.emit('engine:unit-status', null)
    expect(game.unit).toBeNull()
    expect(game.crouched).toBe(true)
  })

  it('keeps the simulation apart from the selected commando, until a new engine', () => {
    const game = useGameStore()
    const sim: SimStatus = {
      tick: 12,
      paused: false,
      ticksPerSecond: 20,
      lastShot: { tick: 10, shooter: 'BAP2', target: 'COMANDO', outcome: 'hit' },
      lastCode: { tick: 11, code: 'RINT', from: 'CAMPAMENTO', alarm: true },
    }
    bus.emit('engine:sim-status', sim)
    expect(game.unit).toBeNull()
    expect(game.sim).toEqual(sim)
    bus.emit('engine:unit-status', null)
    expect(game.sim).toEqual(sim)
    bus.emit('engine:ready')
    expect(game.sim).toBeNull()
  })

  it('keeps the objectives and the last end or warning, until a new engine', () => {
    const game = useGameStore()
    const none = { soldiers: 0, vehicles: 0, buildings: 0 }
    const report: MissionReport = {
      code: 8,
      result: 'warning',
      score: { ticks: 9, parTicks: 3100, lost: 100, commandos: 3, destroyed: none, total: none },
      stars: { time: 3, damage: 3, merits: 3 },
    }
    bus.emit('engine:objectives', [{ name: 'RADIOEXP', met: true }])
    bus.emit('engine:mission', report)
    expect(game.objectives).toEqual([{ name: 'RADIOEXP', met: true }])
    expect(game.mission).toEqual(report)
    bus.emit('engine:mission', { ...report, code: 2, result: 'lost' })
    expect(game.mission).toMatchObject({ code: 2, result: 'lost' })
    bus.emit('engine:ready')
    expect(game.objectives).toEqual([])
    expect(game.mission).toBeNull()
  })

  it("keeps whether the alarm's indicator is lit, until a new engine", () => {
    const game = useGameStore()
    expect(game.alarm).toBe(false)
    bus.emit('engine:alarm', true)
    expect(game.alarm).toBe(true)
    bus.emit('engine:ready')
    expect(game.alarm).toBe(false)
  })

  it('keeps the watched soldier apart from the selected commando, until a new engine', () => {
    const game = useGameStore()
    const watched: WatchedReport = {
      token: 'BAP2',
      energy: 100,
      death: null,
      brain: { state: 7, event: 7, alert: 12, nerv: 1 },
      sees: ['COMANDO'],
      commandos: [{ token: 'COMANDO', result: 'ok' }],
      gun: { mode: 1, phase: 1, count: 0 },
    }
    bus.emit('engine:watched', watched)
    expect(game.unit).toBeNull()
    expect(game.watched).toEqual(watched)
    bus.emit('engine:watched', null)
    expect(game.watched).toBeNull()
    bus.emit('engine:watched', watched)
    bus.emit('engine:ready')
    expect(game.watched).toBeNull()
  })
})
