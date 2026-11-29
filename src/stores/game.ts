import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus, type UnitStatus } from '@/bridge/bus'

export const useGameStore = defineStore('game', () => {
  /** The selected character crawls (button in the UI). */
  const crouched = ref(false)
  /** Debug: simulation speed multiplier. */
  const simSpeed = ref(1)
  /** Last status of the selected character, as the engine reports it. */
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

  // A new engine (first mount, HMR) starts standing and at speed 1: send it the current state.
  bus.on('engine:ready', () => {
    unit.value = null
    bus.emit('ui:crouch', { crouched: crouched.value })
    bus.emit('ui:sim-speed', { multiplier: simSpeed.value })
  })
  bus.on('engine:unit-status', (status) => {
    unit.value = status
  })

  return { crouched, simSpeed, unit, setCrouched, toggleCrouched, setSimSpeed, step }
})
