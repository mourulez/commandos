<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'

import { useSharpImage } from './sharp'

const props = defineProps<{ text: string; scale: number; heading?: boolean }>()
const fontSize = computed(() => (props.heading ? 89 : 55))
const bitmap = ref<string | null>(null)
const width = ref(0)
const { src, sharp } = useSharpImage(
  () => bitmap.value,
  () => props.scale,
)

// Typeset once at the native scale of the menu artwork. A change of viewport size
// only rescales that image, exactly like the frame in VerbCard.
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
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(label).width) + 4
  canvas.height = size + 8
  ctx.font = font
  ctx.fillStyle = '#fff'
  ctx.fillText(label, 2, size)
  width.value = canvas.width
  bitmap.value = canvas.toDataURL()
})
</script>

<template>
  <span class="label" :style="{ fontSize: fontSize * scale + 'px' }">
    <span :class="{ accessible: src }">{{ text }}</span>
    <img
      v-if="src"
      :src="src"
      :class="{ sharp: sharp || scale < 1 }"
      :style="{ width: width * scale + 'px' }"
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

/* As with the verb icons, let the browser filter a reduction. */
.sharp {
  image-rendering: auto;
}
</style>
