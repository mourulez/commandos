import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bus } from '@/bridge/bus'

export const useUiStore = defineStore('ui', () => {
  const isFullscreen = ref(false)
  const isPaused = ref(false)

  function setFullscreen(value: boolean) {
    isFullscreen.value = value
  }

  // The UI never touches the Pixi ticker or the simulation: it asks the engine through the bus.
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

  function togglePause() {
    if (isPaused.value) resume()
    else pause()
  }

  // A new engine (first mount, HMR) starts running: tell it if the UI is paused.
  bus.on('engine:ready', () => {
    if (isPaused.value) bus.emit('ui:pause')
  })

  return { isFullscreen, isPaused, setFullscreen, pause, resume, togglePause }
})
