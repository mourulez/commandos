<script setup lang="ts">
import { useSquadStore } from '@/stores/squad'
import PortraitCard from './PortraitCard.vue'
import { useMissionPreload } from './missionPreload'
import { preparePortraits } from './portraitImages'
import { useStackLayout } from './stackLayout'

const squad = useSquadStore()
const layout = useStackLayout()
useMissionPreload(async () => {
  // Fullscreen or rotation can change the required copies during loading.
  let scale: number
  do {
    scale = layout.value.scale
    await preparePortraits(
      squad.members.map((member) => member.name),
      scale,
    )
  } while (layout.value.scale !== scale)
})
</script>

<template>
  <div v-if="squad.members.length > 0" class="squad" :style="{ gap: layout.gap }">
    <PortraitCard
      v-for="member in squad.members"
      :key="member.token"
      :member="member"
      :scale="layout.scale"
      @select="(add) => squad.select(member.token, add)"
    />
  </div>
</template>

<style scoped>
/* A stack in the bottom-left corner, inside the safe area; only the cards take input. */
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
