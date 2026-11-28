import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus } from '@/bridge/bus'

export const useUiStore = defineStore('ui', () => {
  const isFullscreen = ref(false)
  const isPaused = ref(false)

  function setFullscreen(value: boolean) {
    isFullscreen.value = value
  }

  // The UI never touches the Pixi ticker: it asks the engine through the bus.
  function pause() {
    if (isPaused.value) return
    isPaused.value = true
    bus.emit('ui:pause')
  }

  function resume() {
    if (!isPaused.value) return
    isPaused.value = false
    bus.emit('ui:resume')
  }

  return { isFullscreen, isPaused, setFullscreen, pause, resume }
})
