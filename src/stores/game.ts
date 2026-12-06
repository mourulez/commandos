import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus, type UnitStatus } from '@/bridge/bus'

export const useGameStore = defineStore('game', () => {
  /**
   * The last selected commando crawls, as the engine reports it (each commando has its own
   * posture). The crouch button sets it for every selected one.
   */
  const crouched = ref(false)
  /** Debug: simulation speed multiplier. */
  const simSpeed = ref(1)
  /** Last status of the last selected commando, as the engine reports it. */
  const unit = ref<UnitStatus | null>(null)

  function setCrouched(value: boolean) {
    crouched.value = value
    bus.emit('ui:crouch', { crouched: value })
  }

  function toggleCrouched() {
    setCrouched(!crouched.value)
  }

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
    crouched.value = false
    bus.emit('ui:sim-speed', { multiplier: simSpeed.value })
  })
  bus.on('engine:unit-status', (status) => {
    unit.value = status
    crouched.value = status.crouched
  })

  return { crouched, simSpeed, unit, setCrouched, toggleCrouched, setSimSpeed, step }
})
