<script setup lang="ts">
// «Jugar misión» (ours): the imported missions side by side, one of them in the middle. A finger
// drags the row, which stops at each mission; the arrows move the focus and the row follows.

import { onMounted, ref, shallowRef, useTemplateRef } from 'vue'

import type { MissionTexts } from '@/formats/str'
import MenuShell from './MenuShell.vue'
import MenuText from './MenuText.vue'
import PixelImage from './PixelImage.vue'
import { PLAYABLE_MISSIONS } from './missionList'
import { loadMissionTexts } from './missionTexts'

/** The size of the pictures (tools/briefingArt.ts). */
const PICTURE = { width: 377, height: 282 }
/** Design units (the menus' 768 rows) a picture is high. */
const PICTURE_HEIGHT = 340

/** `selected`: the mission in the middle at first, the first one without it. */
const props = defineProps<{ selected?: number }>()
const emit = defineEmits<{ play: [number: number]; back: [] }>()

const current = ref(
  PLAYABLE_MISSIONS.find((m) => m.number === props.selected)?.number ??
    PLAYABLE_MISSIONS[0]?.number,
)
const texts = shallowRef<ReadonlyMap<string, MissionTexts>>(new Map())
const track = useTemplateRef<HTMLElement>('track')

/** Only the keyboard moves the row: moving it under a pointer that is down would lose the tap. */
function onFocus(number: number, event: FocusEvent) {
  current.value = number
  const card = event.currentTarget as HTMLElement
  if (!card.scrollIntoView || !card.matches(':focus-visible')) return
  card.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
}

onMounted(() => {
  const card = track.value?.querySelector<HTMLButtonElement>('[data-primary]')
  card?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  card?.focus({ preventScroll: true })

  for (const { id } of PLAYABLE_MISSIONS)
    loadMissionTexts(id).then(
      (loaded) => (texts.value = new Map(texts.value).set(id, loaded)),
      // The mission can still be chosen by its number and picture.
      (error: unknown) => console.warn(error),
    )
})
</script>

<template>
  <MenuShell v-slot="{ grid }" label="Jugar misión" @escape="emit('back')">
    <div
      class="body"
      data-actions
      :style="{ '--card': (PICTURE.width / PICTURE.height) * PICTURE_HEIGHT * grid.layout + 'px' }"
    >
      <h1><MenuText text="Jugar misión" :grid="grid" :size="67" /></h1>
      <div ref="track" class="track">
        <button
          v-for="mission in PLAYABLE_MISSIONS"
          :key="mission.id"
          class="card"
          type="button"
          :data-mission="mission.number"
          :data-primary="mission.number === current ? true : undefined"
          @focus="onFocus(mission.number, $event)"
          @click="emit('play', mission.number)"
        >
          <PixelImage
            :src="mission.picture"
            v-bind="PICTURE"
            :scale="(PICTURE_HEIGHT * grid.layout) / PICTURE.height"
            alt=""
          />
          <MenuText
            v-if="texts.get(mission.id)"
            :text="texts.get(mission.id)!.title"
            :grid="grid"
          />
          <MenuText
            :text="[`Misión ${mission.number}`, texts.get(mission.id)?.date].join(' · ')"
            :grid="grid"
            :size="28"
          />
          <MenuText
            v-if="texts.get(mission.id)"
            :text="texts.get(mission.id)!.place"
            :grid="grid"
            :size="28"
          />
        </button>
      </div>
      <button class="back" type="button" @click="emit('back')">
        <MenuText text="Volver" :grid="grid" />
      </button>
    </div>
  </MenuShell>
</template>

<style scoped>
.body {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: calc(16 * var(--px));
  padding-block: env(safe-area-inset-top) env(safe-area-inset-bottom);
}

h1 {
  margin: 0;
  line-height: 0;
}

.track {
  display: flex;
  align-items: flex-start;
  flex: none;
  width: 100%;
  gap: calc(64 * var(--px));
  /* The first and the last can stop in the middle too; the top and bottom hold the focus ring. */
  padding: 6px max(0px, 50% - var(--card) / 2);
  overflow-x: auto;
  overscroll-behavior: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  touch-action: pan-x;
}

.card {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  gap: calc(8 * var(--px));
  min-width: var(--card);
  line-height: 0;
  scroll-snap-align: center;
  scroll-snap-stop: always;
}

.back {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: calc(413 * var(--px));
  height: max(44px, 80 * var(--px));
}
</style>
<style scoped src="./menuButtons.css"></style>
