<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import ui from '@assets/ui/ui.json'
import { useSquadStore } from '@/stores/squad'
import PortraitCard from './PortraitCard.vue'
import { portraitScale, type ViewportInfo } from './squad'

const squad = useSquadStore()

/**
 * CSS px of the screen the stack leaves free: its bottom margin and, at the top, the debug panel's
 * button. The safe-area insets are on top of these where there are any.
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

/** CSS px per pixel of the portraits and their frames. */
const scale = computed(() =>
  portraitScale(
    viewport.value,
    squad.members.length,
    ui.frame.height,
    viewport.value.height - RESERVED,
    0,
  ),
)
</script>

<template>
  <div v-if="squad.members.length > 0" class="squad">
    <PortraitCard
      v-for="member in squad.members"
      :key="member.token"
      :member="member"
      :scale="scale"
      @select="(add) => squad.select(member.token, add)"
    />
  </div>
</template>

<style scoped>
/* A stack in the bottom-left corner, inside the safe area; only the cards take input. The cards
   touch: the frame is enough of a border. */
.squad {
  position: absolute;
  left: max(16px, env(safe-area-inset-left));
  bottom: max(16px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  pointer-events: none;
  filter: drop-shadow(0 1px 3px rgb(0 0 0 / 0.6));
}
</style>
