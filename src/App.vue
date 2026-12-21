<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'

import DebugPanel from '@/components/DebugPanel.vue'
import GameMenu from '@/components/GameMenu.vue'
import PixiCanvas from '@/components/PixiCanvas.vue'
import RotateDeviceOverlay from '@/components/RotateDeviceOverlay.vue'
import SquadPortraits from '@/components/SquadPortraits.vue'
import VerbStack from '@/components/VerbStack.vue'
import { enterFullscreen } from '@/components/fullscreen'
import { useMusic } from '@/components/music'
import { useDebugStore } from '@/stores/debug'
import { useUiStore } from '@/stores/ui'

const query = new URLSearchParams(window.location.search)
const showDebug = query.get('debug') === '1'
const ui = useUiStore()
const debug = useDebugStore()

// A level URL remains a direct entry point for development. The engine resolves the mission.
const session = ref(query.has('nivel') ? 1 : 0)
const menuOpen = ref(false)
const autoPaused = ref(false)
const burger = useTemplateRef<HTMLButtonElement>('burger')
let pausedBeforeMenu = false

const screen = computed(() => {
  if (!session.value) return 'title'
  if (debug.mapStatus !== 'loaded') return debug.mapStatus
  return menuOpen.value ? 'pause' : null
})

useMusic(
  () => {
    if (!session.value) return 'title'
    return debug.mapStatus === 'loaded' ? 'mission' : null
  },
  () => ui.musicEnabled && !ui.isPaused,
)

function syncFullscreen() {
  ui.isFullscreen = !!document.fullscreenElement
  // Switching apps can end fullscreen without the player choosing to leave it.
  if (!document.hidden) ui.prefersFullscreen = ui.isFullscreen
}

async function restoreFullscreen() {
  if (!ui.prefersFullscreen || !document.fullscreenEnabled || document.fullscreenElement) return
  // A denial should not cause another prompt every time the game resumes.
  if (!(await enterFullscreen())) ui.prefersFullscreen = false
}

function start() {
  void restoreFullscreen()
  session.value = 1
}

function openMenu() {
  if (!session.value || menuOpen.value || debug.mapStatus === 'error') return
  pausedBeforeMenu = ui.isPaused
  ui.pause()
  menuOpen.value = true
}

function onPageHide() {
  if (!session.value) return
  autoPaused.value = true
  openMenu()
}

function onVisibilityChange() {
  if (document.hidden) onPageHide()
}

function onContextMenu(event: MouseEvent) {
  if (event.button !== 2 || !window.matchMedia('(pointer: fine)').matches) return
  if ('pointerType' in event && event.pointerType === 'touch') return
  event.preventDefault()
}

function onKeydown(event: KeyboardEvent) {
  if (
    screen.value ||
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  )
    return
  if (
    event.target instanceof HTMLElement &&
    (event.target.isContentEditable || event.target.matches('input, textarea, select'))
  )
    return
  if (event.key === 'Escape' || event.key.toLowerCase() === 'p') {
    event.preventDefault()
    openMenu()
  }
}

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreen)
  document.addEventListener('visibilitychange', onVisibilityChange)
  document.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('keydown', onKeydown)
  onVisibilityChange()
})

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  document.removeEventListener('contextmenu', onContextMenu)
  window.removeEventListener('pagehide', onPageHide)
  window.removeEventListener('keydown', onKeydown)
})

async function resume() {
  if (document.hidden) return
  void restoreFullscreen()
  if (!pausedBeforeMenu) ui.resume()
  autoPaused.value = false
  menuOpen.value = false
  await nextTick()
  burger.value?.focus({ preventScroll: true })
}

function endSession() {
  // Reset the UI without waking the outgoing engine or its audio.
  autoPaused.value = false
  menuOpen.value = false
  ui.isPaused = false
  debug.mapStatus = 'loading'
}

function restart() {
  endSession()
  session.value++
}

function returnToTitle() {
  endSession()
  session.value = 0
  // Leaving a development level must also restore the default mission for Nueva partida.
  const url = new URL(location.href)
  if (url.searchParams.has('nivel')) {
    url.searchParams.delete('nivel')
    history.replaceState(history.state, '', url)
  }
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
    v-if="screen"
    :key="screen"
    :screen="screen"
    :auto-paused="autoPaused"
    @start="start"
    @resume="resume"
    @restart="restart"
    @leave="returnToTitle"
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
