<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { useUiStore } from '@/stores/ui'
import { useMenuMusic } from './menuMusic'
import background from '@assets/menus/background-wide.png'
import FullscreenButton from './FullscreenButton.vue'
import MenuText from './MenuText.vue'
import { menuGrid } from './menuGrid'
import { useSharpImage } from './sharp'

const props = defineProps<{ screen: 'title' | 'pause' | 'loading' | 'error' }>()
const emit = defineEmits<{ start: []; resume: []; restart: [] }>()
const ui = useUiStore()
useMenuMusic(() => ui.musicEnabled && (props.screen === 'title' || props.screen === 'pause'))
const version =
  document.querySelector<HTMLMetaElement>('meta[name="game-version"]')?.content ?? '0.000'
const submenu = ref<'restart' | 'options' | null>(null)
const primary = useTemplateRef<HTMLButtonElement>('primary')
watch(submenu, () => primary.value?.focus(), { flush: 'post' })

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
onMounted(() => window.addEventListener('resize', resize))
onUnmounted(() => window.removeEventListener('resize', resize))
const { src, sharp } = useSharpImage(
  () => background,
  () => artScale.value,
)

const title = computed(() => {
  if (submenu.value === 'options') return 'Opciones'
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
    <div v-if="screen === 'title' && !submenu" class="fullscreen"><FullscreenButton /></div>
    <h1><MenuText :text="title" :grid="grid" :size="67" /></h1>
    <div class="actions">
      <p v-if="screen === 'loading'" role="status">
        <MenuText text="Cargando misión…" :grid="grid" />
      </p>
      <template v-else-if="screen === 'error'">
        <p role="alert"><MenuText text="Error de carga" :grid="grid" /></p>
        <button type="button" @click="emit('restart')">
          <MenuText text="Reintentar" :grid="grid" />
        </button>
      </template>
      <template v-else-if="submenu === 'restart'">
        <button type="button" @click="emit('restart')">
          <MenuText text="Reiniciar" :grid="grid" />
        </button>
        <button ref="primary" type="button" @click="submenu = null">
          <MenuText text="Cancelar" :grid="grid" />
        </button>
      </template>
      <template v-else-if="submenu === 'options'">
        <button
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
        <button ref="primary" type="button" @click="submenu = null">
          <MenuText text="Volver" :grid="grid" />
        </button>
      </template>
      <template v-else>
        <button v-if="screen === 'title'" type="button" @click="emit('start')">
          <MenuText text="Nueva partida" :grid="grid" />
        </button>
        <button v-else ref="primary" type="button" @click="emit('resume')">
          <MenuText text="Continuar" :grid="grid" />
        </button>
        <button type="button" disabled><MenuText text="Guardar partida" :grid="grid" /></button>
        <button type="button" disabled><MenuText text="Cargar partida" :grid="grid" /></button>
        <button type="button" @click="submenu = 'options'">
          <MenuText text="Opciones" :grid="grid" />
        </button>
        <button v-if="screen === 'pause'" type="button" @click="submenu = 'restart'">
          <MenuText text="Reiniciar nivel" :grid="grid" />
        </button>
      </template>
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
  max-height: calc(94 * var(--px));
  margin: 0;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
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
