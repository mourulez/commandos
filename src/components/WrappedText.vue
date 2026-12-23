<script setup lang="ts">
// A text of the game too long for one line: the menu's lettering, word by word, so that it wraps
// to the width it has.

import { computed } from 'vue'

import MenuText from './MenuText.vue'
import type { MenuGrid } from './menuGrid'

const props = defineProps<{ text: string; grid: MenuGrid; size: number }>()
const words = computed(() => props.text.split(/\s+/).filter(Boolean))
</script>

<template>
  <span class="wrapped">
    <MenuText v-for="(word, i) in words" :key="i" :text="word" :grid="grid" :size="size" />
  </span>
</template>

<style scoped>
.wrapped {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.45em;
  font-size: calc(v-bind(size) * var(--px));
  line-height: 0;
}
</style>
