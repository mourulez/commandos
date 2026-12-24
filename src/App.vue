<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { bus } from '@/bridge/bus'
import DebugPanel from '@/components/DebugPanel.vue'
import GameMenu from '@/components/GameMenu.vue'
import MapScreen from '@/components/MapScreen.vue'
import MissionCarousel from '@/components/MissionCarousel.vue'
import MissionScreen from '@/components/MissionScreen.vue'
import PixiCanvas from '@/components/PixiCanvas.vue'
import RotateDeviceOverlay from '@/components/RotateDeviceOverlay.vue'
import SquadPortraits from '@/components/SquadPortraits.vue'
import VerbStack from '@/components/VerbStack.vue'
import VictoryScreen from '@/components/VictoryScreen.vue'
import { enterFullscreen } from '@/components/fullscreen'
import { useMusic } from '@/components/music'
import score from '@assets/ui/score.json'
import { TEXT_MISSIONS, useMissionTexts } from '@/components/missionTexts'
import { useCampaignStore, type CampaignWin } from '@/stores/campaign'
import { useDebugStore } from '@/stores/debug'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'

const query = new URLSearchParams(window.location.search)
const showDebug = query.get('debug') === '1'
const ui = useUiStore()
const debug = useDebugStore()
const game = useGameStore()
const missionTexts = useMissionTexts()
const campaign = useCampaignStore()
const missions: Readonly<Record<string, string>> = score.campaign

// A level URL remains a direct entry point for development. The engine resolves the mission.
const session = ref(query.has('nivel') ? 1 : 0)
const menuOpen = ref(false)
/** «Mapa y objetivos», over the pause menu; and the menu is back from it (focus). */
const mapOpen = ref(false)
const fromMap = ref(false)
const autoPaused = ref(false)
/** «Jugar misión»: its list is in front of the title, or the title is back from it (focus). */
const choosing = ref(false)
const fromList = ref(false)
const chosen = ref<number>()
// Whether the running mission was chosen in the list, so it is played on its own.
// Kept in the history entry too: reloading the page must not turn it into a campaign game.
const loose = ref(query.has('nivel') && history.state?.loose === true)
/** The level the URL names, whichever history entry the browser is at. */
let level = query.get('nivel')
const hidden = ref(document.hidden)
const burger = useTemplateRef<HTMLButtonElement>('burger')
let pausedBeforeMenu = false
let pausedBeforeNotice = false

/** The end or warning on screen. */
const notice = computed(() => game.notices[0] ?? null)
/** Each notice gets its own screen, with its own wait before it takes anything. */
const noticeKey = ref(0)
/** What the last victory added to the campaign. */
const victory = ref<CampaignWin>({ before: 0, total: 0 })
/** The loaded mission's `.NUMMISION`, or 0. */
const missionNumber = computed(() =>
  Number(Object.keys(missions).find((n) => missions[n] === game.missionId) ?? 0),
)
/** The campaign's next mission can be played only once it is imported. */
const hasNext = computed(
  () => !loose.value && TEXT_MISSIONS.includes(missions[String(missionNumber.value + 1)] ?? ''),
)

// Backgrounding a phone can drop Vite's socket. Vite waits for disconnect listeners
// before reconnecting and reloading the page, which would discard the running mission.
if (import.meta.hot) {
  const hot = import.meta.hot
  watch(
    () => session.value !== 0,
    (playing, _, onCleanup) => {
      if (!playing) return
      const ended = new Promise<void>((resolve) => onCleanup(resolve))
      const waitForTitle = () => ended
      hot.on('vite:ws:disconnect', waitForTitle)
      // Vitest provides a partial hot context without off().
      onCleanup(() => hot.off?.('vite:ws:disconnect', waitForTitle))
    },
    { immediate: true },
  )
}

const screen = computed(() => {
  if (!session.value) return 'title'
  if (debug.mapStatus !== 'loaded') return debug.mapStatus
  if (notice.value) return 'notice'
  if (!menuOpen.value) return null
  return mapOpen.value ? 'map' : 'pause'
})

// Sync: the simulation must not run a single tick more behind the screen.
watch(
  notice,
  (current, previous) => {
    if (!current) {
      // Closed, or dropped by a new engine (HMR): the game must not stay paused behind nothing.
      if (previous && !pausedBeforeNotice) ui.resume()
      return
    }
    // Here and not on the screen: it counts once, however many times the screen is painted.
    // A mission played on its own shows its own merits and leaves the campaign as it was.
    if (current.result === 'won' && missionNumber.value) {
      const { merits } = current.stars
      victory.value = loose.value
        ? { before: merits, total: merits }
        : campaign.win(missionNumber.value, merits)
    }
    noticeKey.value++
    if (!previous) pausedBeforeNotice = menuOpen.value ? pausedBeforeMenu : ui.isPaused
    closeMap()
    menuOpen.value = false
    autoPaused.value = false
    ui.pause()
  },
  { flush: 'sync' },
)

watch(
  () => screen.value === 'pause' || screen.value === 'map' || screen.value === 'notice',
  (open) => bus.emit('ui:pause-menu', open),
  { flush: 'sync' },
)

useMusic(
  () => {
    if (!session.value) return 'title'
    return debug.mapStatus === 'loaded' ? 'mission' : null
  },
  // The title has no session to pause, so its music also stops with the page in the background.
  () => ui.musicEnabled && !ui.isPaused && !hidden.value,
  // The end screens have their own music, which plays while everything else is paused.
  {
    screen: () => notice.value,
    enabled: () => ui.musicEnabled && !hidden.value,
  },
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

/** The URL names the level the engine loads; without one, the first. */
function setLevel(number: number | null, alone = false) {
  loose.value = alone
  level = number === null ? null : String(number)
  writeLevel()
}

/** Puts the level on the history entry the browser is at. */
function writeLevel() {
  const url = new URL(location.href)
  if (level === null) url.searchParams.delete('nivel')
  else url.searchParams.set('nivel', level)
  history.replaceState({ ...history.state, loose: loose.value, map: false }, '', url)
}

/**
 * Back or forward between the pause and the map's entry: the map closes, and the entry arrived at,
 * which may still name the level of another mission, takes the current one.
 */
function onPopState() {
  leftMap()
  writeLevel()
}

function start() {
  void restoreFullscreen()
  fromList.value = false
  session.value = 1
}

function openList() {
  fromList.value = false
  choosing.value = true
}

function closeList() {
  choosing.value = false
  fromList.value = true
}

function playMission(number: number) {
  choosing.value = false
  chosen.value = number
  setLevel(number, true)
  start()
}

function openMenu() {
  if (!session.value || menuOpen.value || notice.value || debug.mapStatus === 'error') return
  pausedBeforeMenu = ui.isPaused
  ui.pause()
  menuOpen.value = true
}

/** The map has an entry of its own in the history, so that the back gesture leaves it. */
function openMap() {
  history.pushState({ ...history.state, map: true }, '')
  mapOpen.value = true
}

function closeMap() {
  if (!mapOpen.value) return
  leftMap()
  if (history.state?.map) history.back()
}

/** Also what the back gesture does, the history already being where it should. */
function leftMap() {
  if (!mapOpen.value) return
  mapOpen.value = false
  fromMap.value = true
}

function autoPause() {
  // A mission screen already holds the game, and stays.
  if (!session.value || notice.value) return
  autoPaused.value = true
  openMenu()
}

function onVisibilityChange() {
  hidden.value = document.hidden
  if (document.hidden) autoPause()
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
  // Another window can take focus while the mission is still visible.
  window.addEventListener('blur', autoPause)
  window.addEventListener('pagehide', autoPause)
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('popstate', onPopState)
  onVisibilityChange()
})

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  document.removeEventListener('contextmenu', onContextMenu)
  window.removeEventListener('blur', autoPause)
  window.removeEventListener('pagehide', autoPause)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('popstate', onPopState)
})

async function resume() {
  if (document.hidden) return
  void restoreFullscreen()
  if (!pausedBeforeMenu) ui.resume()
  fromMap.value = false
  autoPaused.value = false
  menuOpen.value = false
  await nextTick()
  burger.value?.focus({ preventScroll: true })
}

async function closeNotice() {
  if (document.hidden) return
  void restoreFullscreen()
  game.dismissNotice()
  if (notice.value) return
  await nextTick()
  burger.value?.focus({ preventScroll: true })
}

function endSession() {
  // Reset the UI without waking the outgoing engine or its audio.
  autoPaused.value = false
  menuOpen.value = false
  closeMap()
  fromMap.value = false
  ui.isPaused = false
  game.clearNotices()
  debug.mapStatus = 'loading'
}

function restart() {
  endSession()
  session.value++
}

/** The URL names the level, so restarting stays in it. */
function nextMission() {
  setLevel(missionNumber.value + 1)
  restart()
}

function returnToTitle() {
  endSession()
  session.value = 0
  // Leaving a level must also restore the default mission for Nueva partida.
  setLevel(null)
}

/** From the end of a mission: one played on its own goes back to the list, on it. */
function leaveMission() {
  const alone = loose.value
  if (alone && missionNumber.value) chosen.value = missionNumber.value
  returnToTitle()
  choosing.value = alone
}
</script>

<template>
  <template v-if="session">
    <PixiCanvas :key="session" />
    <div v-show="!screen" class="ui-layer">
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
  <template v-if="screen === 'notice' && notice">
    <VictoryScreen
      v-if="notice.result === 'won'"
      :key="noticeKey"
      :texts="missionTexts(game.missionId)"
      :report="notice"
      :campaign="victory"
      :has-next="hasNext"
      @next="nextMission"
      @restart="restart"
      @leave="leaveMission"
    />
    <MissionScreen
      v-else
      :key="noticeKey"
      :report="notice"
      :texts="missionTexts(game.missionId)"
      @resume="closeNotice"
      @restart="restart"
      @leave="leaveMission"
    />
  </template>
  <MissionCarousel
    v-else-if="screen === 'title' && choosing"
    :selected="chosen"
    @play="playMission"
    @back="closeList"
  />
  <MapScreen
    v-else-if="screen === 'map' && game.missionId"
    :mission="game.missionId"
    :texts="missionTexts(game.missionId)"
    :objectives="game.objectives"
    @back="closeMap"
  />
  <GameMenu
    v-else-if="screen && screen !== 'notice' && screen !== 'map'"
    :key="screen"
    :screen="screen"
    :auto-paused="autoPaused"
    :focus-missions="fromList"
    :focus-map="fromMap"
    @map="openMap"
    @start="start"
    @missions="openList"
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
