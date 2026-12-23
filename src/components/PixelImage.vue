<script setup lang="ts">
// A drawing of the game, `scale` CSS px for each of its pixels.

import { useSharpImage } from './sharp'

const props = defineProps<{
  src: string
  width: number
  height: number
  scale: number
  alt: string
}>()
const { src: shown, sharp } = useSharpImage(
  () => props.src,
  () => props.scale,
)
</script>

<template>
  <img
    :class="{ sharp }"
    :src="shown ?? src"
    :style="{ width: width * scale + 'px', height: height * scale + 'px' }"
    :alt="alt"
    draggable="false"
  />
</template>

<style scoped>
img {
  display: block;
  image-rendering: pixelated;
}

.sharp {
  image-rendering: auto;
}
</style>
