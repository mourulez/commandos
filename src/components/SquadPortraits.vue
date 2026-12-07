<script setup lang="ts">
import { useSquadStore } from '@/stores/squad'
import PortraitCard from './PortraitCard.vue'
import { useStackScale } from './stackLayout'

const squad = useSquadStore()

/** CSS px per pixel of the portraits and their frames: the verbs' too. */
const scale = useStackScale()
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
  left: max(12px, env(safe-area-inset-left));
  bottom: max(12px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  pointer-events: none;
  filter: drop-shadow(0 1px 3px rgb(0 0 0 / 0.6));
}
</style>
