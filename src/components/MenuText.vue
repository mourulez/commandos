<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'

import { maskLettering, menuFontSize, type MenuGrid } from './menuGrid'
import { useSharpImage } from './sharp'

const props = defineProps<{ text: string; grid: MenuGrid; size?: number }>()
const fontSize = computed(() => menuFontSize(props.size ?? 41, props.grid))
const bitmap = ref<string | null>(null)
const width = ref(0)
const { src, sharp } = useSharpImage(
  () => bitmap.value,
  () => props.grid.pixel,
)

// Rasterize at game resolution. Only useSharpImage enlarges the finished glyphs.
watchEffect(async (onCleanup) => {
  const size = fontSize.value
  const label = props.text.toUpperCase()
  bitmap.value = null
  let stale = false
  onCleanup(() => (stale = true))
  const font = size + 'px "Saira Stencil One"'
  if (!document.fonts) return
  try {
    await document.fonts.load(font)
  } catch {
    // Leave the readable HTML fallback if the font could not load.
    return
  }
  if (stale) return

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  // Below 22 px the nearest whole-pixel edges of neighbouring letters can touch.
  const spacing = size < 22 ? '1px' : '0px'
  ctx.font = font
  ctx.letterSpacing = spacing
  canvas.width = Math.ceil(ctx.measureText(label).width) + 4
  canvas.height = size + 8
  ctx.font = font
  ctx.letterSpacing = spacing
  ctx.fillStyle = '#fff'
  ctx.fillText(label, 2, size)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  maskLettering(pixels.data)
  ctx.putImageData(pixels, 0, 0)
  width.value = canvas.width
  bitmap.value = canvas.toDataURL()
})
</script>

<template>
  <span class="label" :style="{ fontSize: fontSize * grid.pixel + 'px' }">
    <span :class="{ accessible: src }">{{ text }}</span>
    <img
      v-if="src"
      :src="src"
      :class="{ sharp }"
      :style="{ width: width * grid.pixel + 'px' }"
      alt=""
      draggable="false"
    />
  </span>
</template>

<style scoped>
@font-face {
  font-family: 'Saira Stencil One';
  src: url('@assets/menus/SairaStencilOne-Regular.ttf') format('truetype');
}

.label {
  position: relative;
  display: inline-block;
  white-space: nowrap;
  font:
    normal 1em / 1 'Saira Stencil One',
    sans-serif;
  text-transform: uppercase;
}

.accessible {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

img {
  display: block;
  image-rendering: pixelated;
}

.sharp {
  image-rendering: auto;
}
</style>
