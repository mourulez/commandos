<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue'

import DebugPanel from '@/components/DebugPanel.vue'
import GameMenu from '@/components/GameMenu.vue'
import PixiCanvas from '@/components/PixiCanvas.vue'
import RotateDeviceOverlay from '@/components/RotateDeviceOverlay.vue'
import SquadPortraits from '@/components/SquadPortraits.vue'
import VerbStack from '@/components/VerbStack.vue'
import { enterFullscreen } from '@/components/fullscreen'
import { useDebugStore } from '@/stores/debug'
import { useUiStore } from '@/stores/ui'

const query = new URLSearchParams(window.location.search)
const showDebug = query.get('debug') === '1'
const ui = useUiStore()
const debug = useDebugStore()

// A level URL remains a direct entry point for development. The engine resolves the mission.
const session = ref(query.has('nivel') ? 1 : 0)
const menuOpen = ref(false)
const burger = useTemplateRef<HTMLButtonElement>('burger')
let pausedBeforeMenu = false

function start() {
  // Request synchronously from the click. A denied request must not block the game.
  void enterFullscreen()
  session.value = 1
}

function openMenu() {
  pausedBeforeMenu = ui.isPaused
  ui.pause()
  menuOpen.value = true
}

async function resume() {
  void enterFullscreen()
  if (!pausedBeforeMenu) ui.resume()
  menuOpen.value = false
  await nextTick()
  burger.value?.focus({ preventScroll: true })
}

function restart() {
  // Only a restart remounts PixiCanvas. Keep the existing engine alive throughout a pause.
  menuOpen.value = false
  ui.resume()
  debug.mapStatus = 'loading'
  session.value++
}
</script>

<template>
  <template v-if="session">
    <PixiCanvas :key="session" />
    <div v-show="!menuOpen && debug.mapStatus === 'loaded'" class="ui-layer">
      <button
        ref="burger"
        class="burger"
        type="button"
        aria-label="Abrir menú de pausa"
        @click="openMenu"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 5h18M3 12h18M3 19h18" />
        </svg>
      </button>
      <DebugPanel v-if="showDebug" />
      <SquadPortraits />
      <VerbStack />
    </div>
  </template>
  <GameMenu
    v-if="!session || menuOpen || debug.mapStatus !== 'loaded'"
    :screen="
      !session ? 'title' : menuOpen ? 'pause' : debug.mapStatus === 'error' ? 'error' : 'loading'
    "
    @start="start"
    @resume="resume"
    @restart="restart"
  />
  <RotateDeviceOverlay />
</template>

<style scoped>
.ui-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
    max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
}

.burger {
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.25);
  border-radius: 10px;
  background: rgb(0 0 0 / 0.45);
  color: #fff;
  cursor: pointer;
}

.burger:hover {
  background: rgb(0 0 0 / 0.65);
}

.burger:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
}

.burger svg {
  width: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.25;
  stroke-linecap: round;
}
</style>
