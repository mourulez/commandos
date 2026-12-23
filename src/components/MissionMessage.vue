<script setup lang="ts">
// A text of the game, broken where it says, each line in the menu's lettering.

import { computed } from 'vue'

import MenuText from './MenuText.vue'
import type { MenuGrid } from './menuGrid'
import { MESSAGE_MIN_PIXELS, messageSize } from './missionScreen'

const props = defineProps<{ text: string; grid: MenuGrid; width: number }>()
const lines = computed(() => props.text.split('\n'))
const size = computed(() => messageSize(lines.value, props.width, props.grid))
</script>

<template>
  <p class="message">
    <MenuText
      v-for="(line, i) in lines"
      :key="i"
      :text="line"
      :grid="grid"
      :size="size"
      :min="MESSAGE_MIN_PIXELS"
    />
  </p>
</template>

<style scoped>
.message {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25em;
  margin: 0;
  text-align: center;
}
</style>
