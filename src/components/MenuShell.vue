<script setup lang="ts">
// What every full screen of the game shares: the backdrop, the lettering's grid and the keyboard.

import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'

import background from '@assets/menus/background-wide.webp'
import { menuGrid } from './menuGrid'
import { useSharpImage } from './sharp'

defineProps<{ label: string }>()
const emit = defineEmits<{ escape: [] }>()
const root = useTemplateRef<HTMLElement>('root')

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
    return
  if (event.key === 'Enter') {
    if (event.repeat) event.preventDefault()
    else if (document.activeElement === document.body)
      root.value?.querySelector<HTMLButtonElement>('[data-primary]')?.click()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    if (!event.repeat) emit('escape')
    return
  }
  // Options one under the other or side by side.
  const back = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
  if (!back && event.key !== 'ArrowDown' && event.key !== 'ArrowRight') return
  const buttons = Array.from(
    root.value?.querySelectorAll<HTMLButtonElement>('[data-actions] button:enabled') ?? [],
  )
  if (!buttons.length) return
  event.preventDefault()
  const index = buttons.findIndex((button) => button === document.activeElement)
  const next = back ? (index < 0 ? 0 : index) - 1 : index + 1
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
})
onUnmounted(() => {
  window.removeEventListener('resize', resize)
  window.removeEventListener('keydown', onKeydown)
})
const { src, sharp } = useSharpImage(
  () => background,
  () => artScale.value,
)
</script>

<template>
  <section ref="root" class="menu" :style="{ '--px': grid.layout + 'px' }" :aria-label="label">
    <img
      class="backdrop"
      :class="{ sharp: sharp || artScale < 1 }"
      :src="src ?? background"
      alt=""
      draggable="false"
    />
    <slot :grid="grid" :width="viewport.width" />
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
</style>
