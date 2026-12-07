<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import ui from '@assets/ui/ui.json'
import { useVerbsStore } from '@/stores/verbs'
import { portraitScale, type ViewportInfo } from './squad'
import VerbCard from './VerbCard.vue'

const verbs = useVerbsStore()

/**
 * CSS px of the screen the stack leaves free: its bottom margin and, at the top, the fullscreen
 * button and its gap, as the portraits leave theirs. The safe-area insets are on top of these.
 */
const RESERVED = 16 + 72

const readViewport = (): ViewportInfo => ({
  width: window.innerWidth,
  height: window.innerHeight,
  pixelRatio: window.devicePixelRatio || 1,
  coarse: matchMedia('(pointer: coarse)').matches,
})
const viewport = ref(readViewport())
const onResize = () => (viewport.value = readViewport())
onMounted(() => window.addEventListener('resize', onResize))
onUnmounted(() => window.removeEventListener('resize', onResize))

/** CSS px per pixel of the frames: the portraits' size, smaller if the stack does not fit. */
const scale = computed(() =>
  portraitScale(
    viewport.value,
    verbs.entries.length,
    ui.verbs.frame.height,
    viewport.value.height - RESERVED,
    0,
  ),
)
</script>

<template>
  <!-- The entries come from the bottom up: the column is reversed. -->
  <div v-if="verbs.entries.length > 0" class="verbs">
    <VerbCard
      v-for="verb in verbs.entries"
      :key="verb.id"
      :verb="verb"
      :scale="scale"
      @press="verbs.press(verb.id)"
    />
  </div>
</template>

<style scoped>
/* A stack in the bottom-right corner, the mirror of the portraits'; only the cards take input.
   It sinks to the bottom of the column, under the fullscreen button. */
.verbs {
  margin-top: auto;
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  pointer-events: none;
  filter: drop-shadow(0 1px 3px rgb(0 0 0 / 0.6));
}
</style>
