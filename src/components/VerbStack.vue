<script setup lang="ts">
import { useVerbsStore } from '@/stores/verbs'
import { useMissionPreload } from './missionPreload'
import { useStackLayout } from './stackLayout'
import { prepareVerbImages } from './verbImages'
import VerbCard from './VerbCard.vue'

const verbs = useVerbsStore()
const layout = useStackLayout()
useMissionPreload(prepareVerbImages)
</script>

<template>
  <!-- The entries come from the bottom up: the column is reversed. -->
  <div v-if="verbs.entries.length > 0" class="verbs" :style="{ gap: layout.gap }">
    <VerbCard
      v-for="verb in verbs.entries"
      :key="verb.id"
      :verb="verb"
      :scale="layout.scale"
      @press="verbs.press(verb.id)"
    />
  </div>
</template>

<style scoped>
/* A stack in the bottom-right corner, the mirror of the portraits'; only the cards take input. */
.verbs {
  position: absolute;
  right: max(12px, env(safe-area-inset-right));
  bottom: max(12px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  pointer-events: none;
  filter: drop-shadow(0 1px 3px rgb(0 0 0 / 0.6));
}
</style>
