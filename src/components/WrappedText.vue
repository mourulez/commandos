<script setup lang="ts">
// A text of the game too long for one line: the menu's lettering, word by word, so that it wraps
// to the width it has. Spaced as the font spaces a line drawn whole.

import { computed } from 'vue'

import MenuText from './MenuText.vue'
import { menuFontSize, type MenuGrid } from './menuGrid'

/** The space of Saira Stencil One, in ems. */
const SPACE_EMS = 0.26
/** From one line to the next, in ems. */
const LINE_EMS = 1.35

const props = defineProps<{ text: string; grid: MenuGrid; size: number }>()
const words = computed(() => props.text.split(/\s+/).filter(Boolean))

/** In CSS px, from what `MenuText` draws: `size + 8` game px high, with 2 of air at each side. */
const spacing = computed(() => {
  const font = menuFontSize(props.size, props.grid)
  const { pixel } = props.grid
  // MenuText adds a game pixel after each letter of its smallest sizes.
  const letter = font < 22 ? 1 : 0
  return {
    '--gap': (SPACE_EMS * font + letter) * pixel + 'px',
    '--side': -2 * pixel + 'px',
    '--line': ((LINE_EMS * font - (font + 8)) / 2) * pixel + 'px',
  }
})
</script>

<template>
  <span class="wrapped" :style="spacing">
    <MenuText v-for="(word, i) in words" :key="i" :text="word" :grid="grid" :size="size" />
  </span>
</template>

<style scoped>
.wrapped {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--gap);
  line-height: 0;
}

.wrapped > * {
  margin: var(--line) var(--side);
}
</style>
