<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import background from '@assets/menus/background-wide.png'
import FullscreenButton from './FullscreenButton.vue'
import MenuText from './MenuText.vue'
import { useSharpImage } from './sharp'

const props = defineProps<{ screen: 'title' | 'pause' | 'loading' | 'error' }>()
const emit = defineEmits<{ start: []; resume: []; restart: [] }>()
const confirming = ref(false)
const primary = useTemplateRef<HTMLButtonElement>('primary')
watch(confirming, () => primary.value?.focus(), { flush: 'post' })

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
  if (props.screen !== 'pause') return 'Menú principal'
  return confirming.value ? '¿Reiniciar nivel?' : 'Pausa'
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
    <div class="fullscreen"><FullscreenButton /></div>
    <h1><MenuText :text="title" :scale="scale" heading /></h1>
    <div class="actions">
      <button v-if="screen === 'title'" type="button" @click="emit('start')">
        <MenuText text="Nueva partida" :scale="scale" />
      </button>
      <p v-else-if="screen === 'loading'" role="status">
        <MenuText text="Cargando misión…" :scale="scale" />
      </p>
      <template v-else-if="screen === 'error'">
        <p role="alert"><MenuText text="Error de carga" :scale="scale" /></p>
        <button type="button" @click="emit('restart')">
          <MenuText text="Reintentar" :scale="scale" />
        </button>
      </template>
      <template v-else-if="confirming">
        <button type="button" @click="emit('restart')">
          <MenuText text="Reiniciar" :scale="scale" />
        </button>
        <button ref="primary" type="button" @click="confirming = false">
          <MenuText text="Cancelar" :scale="scale" />
        </button>
      </template>
      <template v-else>
        <button type="button" @click="confirming = true">
          <MenuText text="Reiniciar nivel" :scale="scale" />
        </button>
        <button ref="primary" type="button" @click="emit('resume')">
          <MenuText text="Continuar" :scale="scale" />
        </button>
      </template>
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

/* The title is centred. The options share the left edge of the reference's column. */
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
  width: calc(512 * var(--px));
}

.actions > * {
  display: flex;
  align-items: flex-start;
  width: 100%;
  height: max(24px, 70 * var(--px));
  margin: 0;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
}

/* Extend the first and last hit targets into empty space without shifting the lettering. */
button {
  cursor: pointer;
  touch-action: manipulation;
  position: relative;
}

button::before {
  content: '';
  position: absolute;
  inset: 0;
}

button:first-child::before {
  top: min(0px, 100% - 44px);
}

button:last-child::before {
  bottom: min(0px, 100% - 44px);
}

button:focus-visible {
  outline: 1px dashed white;
  outline-offset: 3px;
}

button:active {
  opacity: 0.6;
}

@media (hover: hover) {
  button:hover {
    opacity: 0.8;
  }
}
</style>
