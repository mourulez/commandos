<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

import { useUiStore } from '@/stores/ui'

const ui = useUiStore()

// iPhone Safari has no Fullscreen API for regular elements: hide the button there.
const supported = document.fullscreenEnabled === true

function syncState() {
  ui.setFullscreen(document.fullscreenElement !== null)
}

async function lockLandscape() {
  const orientation = screen.orientation
  if (!orientation || typeof orientation.lock !== 'function') return
  try {
    await orientation.lock('landscape')
  } catch {
    // Not every browser allows locking; RotateDeviceOverlay is the fallback.
  }
}

async function toggle() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      await lockLandscape()
    }
  } catch (error) {
    console.warn('Fullscreen request failed', error)
  }
}

onMounted(() => {
  syncState()
  document.addEventListener('fullscreenchange', syncState)
})

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', syncState)
})
</script>

<template>
  <button
    v-if="supported"
    type="button"
    class="fullscreen-button"
    :aria-label="ui.isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'"
    :title="ui.isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'"
    @click="toggle"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path v-if="ui.isFullscreen" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
      <path v-else d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  </button>
</template>

<style scoped>
.fullscreen-button {
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.25);
  border-radius: 10px;
  background: rgb(0 0 0 / 0.45);
  color: #fff;
  cursor: pointer;
}

.fullscreen-button:hover {
  background: rgb(0 0 0 / 0.65);
}

.fullscreen-button:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
