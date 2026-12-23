<script setup lang="ts">
// The score screen (FUN_005741d0, docs/motor/mision.md §6.3), on the menus' backdrop and without
// the next mission's password. Its labels and the names of the ranks are those painted on the
// original's backgrounds, with the accents they lack there (ours).

import { computed, useTemplateRef, watch } from 'vue'

import type { MissionReport } from '@/bridge/bus'
import type { MissionTexts } from '@/formats/str'
import { rankOf, rankProgress } from '@/sim/score'
import type { CampaignWin } from '@/stores/campaign'
import score from '@assets/ui/score.json'
import MenuShell from './MenuShell.vue'
import MenuText from './MenuText.vue'
import MissionMessage from './MissionMessage.vue'
import PixelImage from './PixelImage.vue'
import { useAcceptDelay } from './missionScreen'
import { missionMessage } from './missionTexts'

const props = defineProps<{
  texts: MissionTexts | undefined
  report: MissionReport
  campaign: CampaignWin
  hasNext: boolean
}>()
const emit = defineEmits<{ next: []; restart: []; leave: [] }>()

const RANKS = [
  'Cabo furriel',
  'Cabo',
  'Sargento',
  'Sargento mayor',
  'Teniente',
  'Capitán',
  'Comandante',
  'Coronel',
  'Brigadier',
  'General',
  'Mariscal de campo',
]

const urls = import.meta.glob<string>('@assets/ui/score/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
function art(image: { file: string; width: number; height: number }) {
  const src = Object.entries(urls).find(([path]) => path.endsWith('/' + image.file))![1]
  return { src, width: image.width, height: image.height }
}

const star = art(score.stars.mission)
const merit = art(score.stars.merit)
const losses = computed(() => {
  const { soldiers, vehicles, buildings } = props.report.score.destroyed
  return [
    { label: 'Soldados', count: soldiers, icon: art(score.icons.soldiers) },
    { label: 'Vehículos', count: vehicles, icon: art(score.icons.vehicles) },
    { label: 'Edificios', count: buildings, icon: art(score.icons.buildings) },
  ]
})
const marks = computed(() => [
  { label: 'Tiempo de misión', stars: props.report.stars.time, image: star },
  { label: 'Daño recibido', stars: props.report.stars.damage, image: star },
  { label: 'Mérito de la misión', stars: props.report.stars.merits, image: merit },
])
const rank = computed(() => rankOf(props.campaign.total))
const progress = computed(() => rankProgress(props.campaign.total))
const promoted = computed(() => rank.value > rankOf(props.campaign.before))
const uniform = computed(() => art(score.uniforms[rank.value]!))

/** The screen's drawings were for 480 rows, and the menus are laid out on 768. */
const ART = 1.6
/** Design units the uniform is high. */
const UNIFORM_HEIGHT = 410

const ready = useAcceptDelay()
const primary = useTemplateRef<HTMLButtonElement>('primary')
watch(ready, () => primary.value?.focus({ preventScroll: true }), { flush: 'post' })
</script>

<template>
  <MenuShell v-slot="{ grid, width }" label="Victoria">
    <div class="score" role="alertdialog" aria-label="Victoria">
      <MissionMessage :text="missionMessage(texts, 'IOK2')" :grid="grid" :width="width" />
      <div class="columns">
        <div class="rows">
          <p class="heading"><MenuText text="Pérdidas enemigas" :grid="grid" :size="34" /></p>
          <div v-for="loss in losses" :key="loss.label" class="row loss">
            <span class="icon">
              <PixelImage v-bind="loss.icon" :scale="ART * grid.layout" alt="" />
            </span>
            <MenuText :text="loss.label" :grid="grid" :size="30" />
            <span class="value"
              ><MenuText :text="String(loss.count)" :grid="grid" :size="34"
            /></span>
          </div>
          <div
            v-for="(mark, i) in marks"
            :key="mark.label"
            class="row mark"
            :class="{ last: i === 2 }"
          >
            <MenuText :text="mark.label" :grid="grid" :size="30" />
            <span class="value" role="img" :aria-label="`${mark.label}: ${mark.stars} de 3`">
              <PixelImage
                v-for="n in 3"
                :key="n"
                v-bind="mark.image"
                :class="{ empty: n > mark.stars }"
                :scale="ART * grid.layout"
                alt=""
              />
            </span>
          </div>
          <div class="row mark">
            <MenuText text="Mérito" :grid="grid" :size="30" />
            <span class="value progress" role="img" :aria-label="`Mérito: ${progress} de 5`">
              <PixelImage
                v-for="n in 5"
                :key="n"
                v-bind="merit"
                :class="{ empty: n > progress }"
                :scale="ART * grid.layout"
                alt=""
              />
            </span>
          </div>
        </div>
        <div class="rank">
          <p v-if="promoted" class="promotion">
            <MenuText text="Ascendido a" :grid="grid" :size="34" />
          </p>
          <p class="name"><MenuText :text="RANKS[rank]!" :grid="grid" :size="34" /></p>
          <PixelImage
            :key="rank"
            class="uniform"
            v-bind="uniform"
            :scale="(UNIFORM_HEIGHT * grid.layout) / uniform.height"
            :alt="RANKS[rank]!"
          />
        </div>
      </div>
      <div class="options" data-actions>
        <template v-if="ready">
          <button v-if="hasNext" ref="primary" data-primary type="button" @click="emit('next')">
            <MenuText text="Siguiente misión" :grid="grid" :size="36" />
          </button>
          <button
            :ref="hasNext ? undefined : 'primary'"
            :data-primary="hasNext ? undefined : true"
            type="button"
            @click="emit('restart')"
          >
            <MenuText text="Reiniciar nivel" :grid="grid" :size="36" />
          </button>
          <button type="button" @click="emit('leave')">
            <MenuText text="Menú principal" :grid="grid" :size="36" />
          </button>
        </template>
      </div>
    </div>
  </MenuShell>
</template>

<style scoped>
.score {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: calc(20 * var(--px));
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
    env(safe-area-inset-left);
}

p {
  margin: 0;
  line-height: 0;
}

.columns {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: calc(70 * var(--px));
}

.rows {
  display: flex;
  flex-direction: column;
  min-width: calc(560 * var(--px));
}

.heading {
  display: flex;
  align-items: center;
  height: calc(52 * var(--px));
}

.row {
  display: flex;
  align-items: center;
  gap: calc(20 * var(--px));
}

.loss {
  height: calc(58 * var(--px));
}

.mark {
  height: calc(48 * var(--px));
}

.icon {
  display: flex;
  justify-content: center;
  width: calc(92 * var(--px));
}

.value {
  display: flex;
  margin-left: auto;
  justify-content: flex-end;
}

/* The line of the original's background above the mission's merits. */
.last {
  border-top: max(1px, 2 * var(--px)) solid rgb(255 255 255 / 0.45);
}

/* A star not earned, faint as on the original's background. */
.empty {
  filter: grayscale(1);
  opacity: 0.35;
}

.rank {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(12 * var(--px));
}

.promotion {
  display: flex;
}

.name {
  display: flex;
  align-items: center;
  height: calc(52 * var(--px));
}

.options {
  display: flex;
  justify-content: center;
  /* The three options do not fit side by side with their gap on a 4:3 screen. */
  gap: clamp(0px, 100vw - 1100 * var(--px), 40 * var(--px));
  min-height: max(44px, 80 * var(--px));
}

.options button {
  display: flex;
  align-items: center;
  justify-content: center;
  height: max(44px, 80 * var(--px));
  padding-inline: calc(16 * var(--px));
}
</style>
<style scoped src="./menuButtons.css"></style>
