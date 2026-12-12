import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus, type SimStatus, type UnitStatus, type WatchedReport } from '@/bridge/bus'

export const useGameStore = defineStore('game', () => {
  /**
   * The last selected commando crawls, as the engine reports it (each commando has its own
   * posture; the verb stack changes it).
   */
  const crouched = ref(false)
  /** Debug: simulation speed multiplier. */
  const simSpeed = ref(1)
  /** Last status of the last selected commando, as the engine reports it; null with none. */
  const unit = ref<UnitStatus | null>(null)
  /** The simulation (tick, speed, last stub and last shot), whatever commando is selected. */
  const sim = ref<SimStatus | null>(null)
  /** The soldier the eye shows, as the engine reports it, whatever commando is selected. */
  const watched = ref<WatchedReport | null>(null)

  function setSimSpeed(multiplier: number) {
    simSpeed.value = multiplier
    bus.emit('ui:sim-speed', { multiplier })
  }

  function step() {
    bus.emit('ui:sim-step')
  }

  // A new engine (first mount, HMR) starts at speed 1, with its commandos standing: send it the
  // speed; the posture comes from the engine.
  bus.on('engine:ready', () => {
    unit.value = null
    sim.value = null
    watched.value = null
    crouched.value = false
    bus.emit('ui:sim-speed', { multiplier: simSpeed.value })
  })
  bus.on('engine:unit-status', (status) => {
    unit.value = status
    if (status) crouched.value = status.crouched
  })
  bus.on('engine:sim-status', (status) => {
    sim.value = status
  })
  bus.on('engine:watched', (report) => {
    watched.value = report
  })

  return { crouched, simSpeed, unit, sim, watched, setSimSpeed, step }
})
