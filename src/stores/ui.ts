import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { bus } from '@/bridge/bus'

/** Keep the current session usable when the browser blocks storage. */
function audioPreference(key: string) {
  const enabled = ref(true)
  try {
    enabled.value = localStorage.getItem(key) !== 'off'
  } catch {
    // Default to on.
  }
  watch(enabled, (on) => {
    try {
      localStorage.setItem(key, on ? 'on' : 'off')
    } catch {
      // The preference still applies until the page closes.
    }
  })
  return enabled
}

export const useUiStore = defineStore('ui', () => {
  const isFullscreen = ref(false)
  const isPaused = ref(false)
  const musicEnabled = audioPreference('commandos.music')
  const soundsEnabled = audioPreference('commandos.sounds')
  watch(soundsEnabled, (on) => bus.emit('ui:sounds', on))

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
    bus.emit('ui:sounds', soundsEnabled.value)
    if (isPaused.value) bus.emit('ui:pause')
  })

  return {
    isFullscreen,
    isPaused,
    musicEnabled,
    soundsEnabled,
    setFullscreen,
    pause,
    resume,
    togglePause,
  }
})
