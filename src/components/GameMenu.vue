<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import background from '@assets/menus/background-wide.png'
import FullscreenButton from './FullscreenButton.vue'
import MenuText from './MenuText.vue'
import { useSharpImage } from './sharp'

const props = defineProps<{ screen: 'title' | 'pause' | 'loading' | 'error' }>()
const emit = defineEmits<{ start: []; resume: []; restart: [] }>()
const version =
  document.querySelector<HTMLMetaElement>('meta[name="game-version"]')?.content ?? '0.000'
const submenu = ref<'restart' | 'options' | null>(null)
const primary = useTemplateRef<HTMLButtonElement>('primary')
watch(submenu, () => primary.value?.focus(), { flush: 'post' })

// Coordinates in the 2560 × 1024 artwork. Crop the sides equally in landscape.
// Leave room for the title even in a narrow desktop window.
const readScale = () => Math.min(window.innerHeight / 1024, window.innerWidth / 840)
const scale = ref(readScale())
const resize = () => {
  scale.value = readScale()
}
onMounted(() => window.addEventListener('resize', resize))
onUnmounted(() => window.removeEventListener('resize', resize))
const { src, sharp } = useSharpImage(
  () => background,
  () => scale.value,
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
    :style="{ '--px': scale + 'px' }"
    :aria-label="screen === 'pause' ? 'Pausa' : 'Commandos'"
  >
    <img
      class="backdrop"
      :class="{ sharp: sharp || scale < 1 }"
      :src="src ?? background"
      alt=""
      draggable="false"
    />
    <div v-if="submenu !== 'options'" class="fullscreen"><FullscreenButton /></div>
    <h1><MenuText :text="title" :scale="scale" :size="89" /></h1>
    <div class="actions">
      <p v-if="screen === 'loading'" role="status">
        <MenuText text="Cargando misión…" :scale="scale" />
      </p>
      <template v-else-if="screen === 'error'">
        <p role="alert"><MenuText text="Error de carga" :scale="scale" /></p>
        <button type="button" @click="emit('restart')">
          <MenuText text="Reintentar" :scale="scale" />
        </button>
      </template>
      <template v-else-if="submenu === 'restart'">
        <button type="button" @click="emit('restart')">
          <MenuText text="Reiniciar" :scale="scale" />
        </button>
        <button ref="primary" type="button" @click="submenu = null">
          <MenuText text="Cancelar" :scale="scale" />
        </button>
      </template>
      <template v-else-if="submenu === 'options'">
        <FullscreenButton v-slot="{ active }">
          <MenuText
            :text="active ? 'Salir de pantalla completa' : 'Pantalla completa'"
            :scale="scale"
          />
        </FullscreenButton>
        <button ref="primary" type="button" @click="submenu = null">
          <MenuText text="Volver" :scale="scale" />
        </button>
      </template>
      <template v-else>
        <button v-if="screen === 'title'" type="button" @click="emit('start')">
          <MenuText text="Nueva partida" :scale="scale" />
        </button>
        <button v-else type="button" @click="submenu = 'restart'">
          <MenuText text="Reiniciar nivel" :scale="scale" />
        </button>
        <button type="button" disabled><MenuText text="Guardar partida" :scale="scale" /></button>
        <button type="button" disabled><MenuText text="Cargar partida" :scale="scale" /></button>
        <button type="button" @click="submenu = 'options'">
          <MenuText text="Opciones" :scale="scale" />
        </button>
        <button v-if="screen === 'pause'" ref="primary" type="button" @click="emit('resume')">
          <MenuText text="Continuar" :scale="scale" />
        </button>
      </template>
    </div>
    <div class="version" :aria-label="'Versión ' + version">
      <MenuText :text="version" :scale="scale" :size="34" />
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
  top: calc(50% - 365 * var(--px));
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  line-height: 0;
}

.actions {
  position: absolute;
  top: calc(50% - 211 * var(--px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: min(100%, 840 * var(--px));
  height: calc(500 * var(--px));
}

.actions > * {
  display: flex;
  align-items: center;
  justify-content: center;
  width: max-content;
  min-width: calc(550 * var(--px));
  flex: 1;
  max-height: calc(125 * var(--px));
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
