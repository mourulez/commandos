<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { useUiStore } from '@/stores/ui'
import { useMenuMusic } from './menuMusic'
import background from '@assets/menus/background-wide.png'
import FullscreenButton from './FullscreenButton.vue'
import MenuText from './MenuText.vue'
import { menuGrid } from './menuGrid'
import { useSharpImage } from './sharp'

const props = defineProps<{
  screen: 'title' | 'pause' | 'loading' | 'error'
  autoPaused: boolean
}>()
const emit = defineEmits<{ start: []; resume: []; restart: []; leave: [] }>()
const ui = useUiStore()
useMenuMusic(() => ui.musicEnabled && props.screen === 'title')
const version =
  document.querySelector<HTMLMetaElement>('meta[name="game-version"]')?.content ?? '0.000'
const submenu = ref<'restart' | 'leave' | 'options' | null>(null)
const actions = useTemplateRef<HTMLDivElement>('actions')
const primary = useTemplateRef<HTMLButtonElement>('primary')

watch(
  submenu,
  (current, previous) => {
    const target = current
      ? primary.value
      : actions.value?.querySelector<HTMLButtonElement>(`[data-opens="${previous}"]`)
    target?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
    return
  if (event.key === 'Enter') {
    if (event.repeat) event.preventDefault()
    else if (document.activeElement === document.body) primary.value?.click()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    if (event.repeat) return
    if (submenu.value) submenu.value = null
    else if (props.screen === 'pause' && !props.autoPaused) emit('resume')
    return
  }
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  const buttons = Array.from(
    actions.value?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [],
  )
  if (!buttons.length) return
  event.preventDefault()
  const index = buttons.findIndex((button) => button === document.activeElement)
  const next = event.key === 'ArrowDown' ? index + 1 : (index < 0 ? 0 : index) - 1
  buttons[(next + buttons.length) % buttons.length]?.focus({ preventScroll: true })
}

function readViewport() {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    pixelRatio: window.devicePixelRatio || 1,
    coarse: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  }
}

const viewport = ref(readViewport())
const grid = computed(() => menuGrid(viewport.value))
// Only the backdrop uses artwork coordinates. Its cover crop is independent of lettering.
const artScale = computed(() => Math.max(viewport.value.height / 1024, viewport.value.width / 2560))
const resize = () => {
  viewport.value = readViewport()
}
onMounted(() => {
  window.addEventListener('resize', resize)
  window.addEventListener('keydown', onKeydown)
  if (props.screen !== 'title') primary.value?.focus({ preventScroll: true })
})
onUnmounted(() => {
  window.removeEventListener('resize', resize)
  window.removeEventListener('keydown', onKeydown)
})
const { src, sharp } = useSharpImage(
  () => background,
  () => artScale.value,
)

const title = computed(() => {
  if (submenu.value === 'options') return 'Opciones'
  if (submenu.value === 'leave') return '¿Salir al menú?'
  if (props.screen !== 'pause') return 'Menú principal'
  return submenu.value === 'restart' ? '¿Reiniciar nivel?' : 'Pausa'
})
</script>

<template>
  <section
    class="menu"
    :style="{ '--px': grid.layout + 'px' }"
    :aria-label="screen === 'pause' ? 'Pausa' : 'Commandos'"
  >
    <img
      class="backdrop"
      :class="{ sharp: sharp || artScale < 1 }"
      :src="src ?? background"
      alt=""
      draggable="false"
    />
    <h1><MenuText :text="title" :grid="grid" :size="67" /></h1>
    <div ref="actions" class="actions" :class="{ 'pause-actions': screen === 'pause' && !submenu }">
      <p v-if="screen === 'loading'" role="status">
        <MenuText text="Cargando misión…" :grid="grid" />
      </p>
      <template v-else-if="screen === 'error'">
        <p role="alert"><MenuText text="Error de carga" :grid="grid" /></p>
        <button ref="primary" type="button" @click="emit('restart')">
          <MenuText text="Reintentar" :grid="grid" />
        </button>
      </template>
      <template v-else-if="submenu === 'restart' || submenu === 'leave'">
        <p v-if="submenu === 'leave'">
          <MenuText text="Se perderá el progreso" :grid="grid" :size="34" />
        </p>
        <button v-if="submenu === 'leave'" type="button" @click="emit('leave')">
          <MenuText text="Salir al menú" :grid="grid" />
        </button>
        <button v-else type="button" @click="emit('restart')">
          <MenuText text="Reiniciar" :grid="grid" />
        </button>
        <button ref="primary" type="button" @click="submenu = null">
          <MenuText text="Cancelar" :grid="grid" />
        </button>
      </template>
      <template v-else-if="submenu === 'options'">
        <button
          ref="primary"
          type="button"
          role="switch"
          aria-label="Música"
          :aria-checked="ui.musicEnabled"
          @click="ui.musicEnabled = !ui.musicEnabled"
        >
          <MenuText :text="ui.musicEnabled ? 'Música ON' : 'Música OFF'" :grid="grid" />
        </button>
        <button
          type="button"
          role="switch"
          aria-label="Sonidos"
          :aria-checked="ui.soundsEnabled"
          @click="ui.soundsEnabled = !ui.soundsEnabled"
        >
          <MenuText :text="ui.soundsEnabled ? 'Sonidos ON' : 'Sonidos OFF'" :grid="grid" />
        </button>
        <button type="button" @click="submenu = null">
          <MenuText text="Volver" :grid="grid" />
        </button>
      </template>
      <template v-else>
        <button v-if="screen === 'title'" ref="primary" type="button" @click="emit('start')">
          <MenuText text="Nueva partida" :grid="grid" />
        </button>
        <button v-else ref="primary" type="button" @click="emit('resume')">
          <MenuText text="Continuar" :grid="grid" />
        </button>
        <button v-if="screen === 'pause'" type="button" disabled>
          <MenuText text="Guardar partida" :grid="grid" />
        </button>
        <button type="button" disabled><MenuText text="Cargar partida" :grid="grid" /></button>
        <button data-opens="options" type="button" @click="submenu = 'options'">
          <MenuText text="Opciones" :grid="grid" />
        </button>
        <template v-if="screen === 'pause'">
          <button data-opens="restart" type="button" @click="submenu = 'restart'">
            <MenuText text="Reiniciar nivel" :grid="grid" />
          </button>
          <button data-opens="leave" type="button" @click="submenu = 'leave'">
            <MenuText text="Menú principal" :grid="grid" />
          </button>
        </template>
      </template>
    </div>
    <div v-if="(screen === 'title' || screen === 'pause') && !submenu" class="fullscreen">
      <FullscreenButton />
    </div>
    <div class="version" :aria-label="'Versión ' + version">
      <MenuText :text="version" :grid="grid" :size="26" />
    </div>
  </section>
</template>

<style scoped>
.menu {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #10110b;
  color: white;
}

.backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
}

.backdrop.sharp {
  image-rendering: auto;
}

.fullscreen {
  position: absolute;
  top: max(12px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
}

h1 {
  position: absolute;
  top: calc(50% - 274 * var(--px));
  inset-inline: 0;
  display: flex;
  justify-content: center;
  pointer-events: none;
  margin: 0;
  line-height: 0;
}

.actions {
  position: absolute;
  top: calc(50% - 158 * var(--px));
  inset-inline: 0;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: min(100%, 630 * var(--px));
  height: calc(375 * var(--px));
}

.actions > * {
  display: flex;
  align-items: center;
  justify-content: center;
  width: max-content;
  min-width: calc(413 * var(--px));
  flex: 1;
  max-height: max(44px, 94 * var(--px));
  min-height: 0;
  margin: 0;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
}

/* Reserve room for six independent 44px targets even at 800 × 360. */
.pause-actions {
  top: calc(50% - 211 * var(--px));
  height: min(74%, max(264px, 510 * var(--px)));
}

.menu:has(.pause-actions) h1 {
  top: calc(50% - 334 * var(--px));
}

.version {
  position: absolute;
  bottom: max(12px, env(safe-area-inset-bottom));
  right: max(12px, env(safe-area-inset-right));
  opacity: 0.75;
  line-height: 0;
}

button:disabled {
  opacity: 0.42;
}

button:enabled {
  cursor: pointer;
  touch-action: manipulation;
}

button:focus-visible {
  outline: 1px dashed white;
  outline-offset: 3px;
}

button:enabled:active {
  opacity: 0.6;
}

@media (hover: hover) {
  button:enabled:hover {
    opacity: 0.8;
  }
}
</style>
