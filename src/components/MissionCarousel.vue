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
/** Design units (the menus' 768 rows) a picture is high: what is left of an 800 × 360 screen. */
const PICTURE_HEIGHT = 300

/** `selected`: the mission in the middle at first, the first one without it. */
const props = defineProps<{ selected?: number }>()
const emit = defineEmits<{ play: [number: number]; back: [] }>()

const current = ref(
  PLAYABLE_MISSIONS.find((m) => m.number === props.selected)?.number ??
    PLAYABLE_MISSIONS[0]?.number,
)
const texts = shallowRef<ReadonlyMap<string, MissionTexts>>(new Map())
const track = useTemplateRef<HTMLElement>('track')

/** The mission in the middle of the row is the lit one. */
function onScroll() {
  const centre = (e: Element) => {
    const { x, width } = e.getBoundingClientRect()
    return x + width / 2
  }
  const row = track.value!
  const cards = Array.from(row.querySelectorAll<HTMLElement>('[data-mission]'))
  const away = (card: HTMLElement) => Math.abs(centre(card) - centre(row))
  const middle = cards.reduce((best, card) => (away(card) < away(best) ? card : best))
  current.value = Number(middle.dataset.mission)
}

/** Only the keyboard moves the row: moving it under a pointer that is down would lose the tap. */
function onFocus(event: FocusEvent) {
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
    <h1><MenuText text="Jugar misión" :grid="grid" :size="67" /></h1>
    <div
      class="body"
      data-actions
      :style="{ '--card': (PICTURE.width / PICTURE.height) * PICTURE_HEIGHT * grid.layout + 'px' }"
    >
      <div ref="track" class="track" @scroll.passive="onScroll">
        <button
          v-for="mission in PLAYABLE_MISSIONS"
          :key="mission.id"
          class="card"
          :class="{ middle: mission.number === current }"
          type="button"
          :data-mission="mission.number"
          :data-primary="mission.number === current ? true : undefined"
          @focus="onFocus"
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
/* Where the pause menu, as full as this one, has its title. */
h1 {
  position: absolute;
  top: max(env(safe-area-inset-top), 50% - 334 * var(--px));
  inset-inline: 0;
  display: flex;
  justify-content: center;
  margin: 0;
  line-height: 0;
  pointer-events: none;
}

.body {
  position: absolute;
  top: calc(50% - 240 * var(--px));
  bottom: max(8px, env(safe-area-inset-bottom));
  inset-inline: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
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
  min-width: var(--card);
  line-height: 0;
  scroll-snap-align: center;
  scroll-snap-stop: always;
}

/* Only the mission in the middle is in full light, whatever has the focus or the pointer. */
.track .card:enabled {
  opacity: 0.35;
  transition: opacity 0.2s;
}

.track .card.middle:enabled {
  opacity: 1;
}

.back {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: calc(413 * var(--px));
  height: max(44px, 80 * var(--px));
}
</style>
<style scoped src="./menuButtons.css"></style>
