import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus, type VerbEntry } from '@/bridge/bus'

export const useVerbsStore = defineStore('verbs', () => {
  /** The selection's verb stack, from the bottom up, as the engine reports it. */
  const entries = ref<VerbEntry[]>([])

  /** A touch on a verb: the engine runs it, or arms or disarms it. */
  function press(id: string) {
    bus.emit('ui:verb', { id })
  }

  // The engine owns the verbs and what is armed: a new one (first mount, HMR) sends its stack.
  bus.on('engine:ready', () => {
    entries.value = []
  })
  bus.on('engine:verbs', (verbs) => {
    entries.value = verbs
  })

  return { entries, press }
})
