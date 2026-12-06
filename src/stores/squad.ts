import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus, type SquadMember } from '@/bridge/bus'

export const useSquadStore = defineStore('squad', () => {
  /** The commandos of the mission, in the order of their portraits, as the engine reports them. */
  const members = ref<SquadMember[]>([])

  /** Selects only this commando (`add` false) or adds it to the selection. */
  function select(token: string, add: boolean) {
    bus.emit('ui:select', { token, add })
  }

  // The engine owns the selection: a new one (first mount, HMR) sends its commandos again.
  bus.on('engine:ready', () => {
    members.value = []
  })
  bus.on('engine:squad', (squad) => {
    members.value = squad
  })

  return { members, select }
})
