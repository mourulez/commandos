import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  bus,
  type MissionReport,
  type ObjectiveStatus,
  type SimStatus,
  type UnitStatus,
  type WatchedReport,
} from '@/bridge/bus'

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
  /** The simulation (tick, speed and last shot), whatever commando is selected. */
  const sim = ref<SimStatus | null>(null)
  /** The soldier the eye shows, as the engine reports it, whatever commando is selected. */
  const watched = ref<WatchedReport | null>(null)

  /** The mission's objectives, and which are met; none in a map without them. */
  const objectives = ref<ObjectiveStatus[]>([])
  /** The last end of the mission or warning, as the engine reports it; null before the first. */
  const mission = ref<MissionReport | null>(null)
  /** The ends and warnings whose screen has not been closed, the one to show first. */
  const notices = ref<MissionReport[]>([])
  /** The mission the engine has loaded (`0000`); null while loading. */
  const missionId = ref<string | null>(null)

  /** The alarm's indicator is lit. */
  const alarm = ref(false)

  function dismissNotice() {
    notices.value.shift()
  }

  /** A session ends: nothing of it is left to show. */
  function clearNotices() {
    notices.value = []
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
    sim.value = null
    watched.value = null
    objectives.value = []
    mission.value = null
    notices.value = []
    missionId.value = null
    alarm.value = false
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

  bus.on('engine:objectives', (list) => {
    objectives.value = list
  })
  bus.on('engine:mission', (report) => {
    mission.value = report
    notices.value.push(report)
  })
  bus.on('engine:alarm', (on) => {
    alarm.value = on
  })
  bus.on('engine:map-loaded', ({ mission: id }) => {
    missionId.value = id
  })

  return {
    crouched,
    simSpeed,
    unit,
    sim,
    watched,
    objectives,
    mission,
    notices,
    missionId,
    alarm,
    dismissNotice,
    clearNotices,
    setSimSpeed,
    step,
  }
})
