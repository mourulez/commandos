<script setup lang="ts">
import { computed } from 'vue'

import type { VerbEntry } from '@/bridge/bus'
import ui from '@assets/ui/ui.json'
import { CARD_SIZE } from './squad'
import { frameInterior } from './stackLayout'
import { iconUrl } from './verbImages'
import { iconSrcset, VERB_LABELS } from './verbs'
import './stackCard.css'

const props = defineProps<{
  verb: VerbEntry
  /** CSS pixels per pixel of the frame: the portraits' too (`stackScale`). */
  scale: number
}>()
const emit = defineEmits<{ press: [] }>()

const files = computed(
  () =>
    (ui.verbs.icons as Record<string, { width: number; file: string }[]>)[props.verb.icon] ?? [],
)
const srcset = computed(() => iconSrcset(files.value, iconUrl))
const label = computed(() => VERB_LABELS[props.verb.id] ?? props.verb.id)

// Geometry, in CSS pixels.
const side = computed(() => `${CARD_SIZE * props.scale}px`)
const sizes = computed(() => `${frameInterior(CARD_SIZE, props.scale)}px`)
</script>

<template>
  <button
    type="button"
    class="stack-card verb-card"
    :class="{ armed: verb.armed }"
    :style="{ width: side, height: side }"
    :aria-pressed="verb.kind === 'immediate' ? undefined : verb.armed"
    :aria-label="verb.count === null ? label : `${label}, ${verb.count}`"
    :title="label"
    @click="emit('press')"
    @contextmenu.prevent
  >
    <span class="stack-frame window">
      <img v-if="srcset" class="icon" :srcset="srcset" :sizes="sizes" alt="" draggable="false" />
      <span v-if="verb.count !== null" class="count">{{ verb.count }}</span>
    </span>
  </button>
</template>

<style scoped>
.verb-card {
  touch-action: manipulation;
}

/* Keep the original icon's proportions and smoothing. */
.icon {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: auto;
}

/* The counter, in the top-right corner of the window. */
.count {
  position: absolute;
  top: 6%;
  right: 10%;
  color: #fff;
  font:
    normal 13px/1 'Saira Stencil One',
    sans-serif;
  font-variant-numeric: tabular-nums;
  text-shadow:
    0 0 2px #000,
    1px 1px 0 #000;
}

/* Armed: a thin line of colour over the window. */
.armed .window::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 2px #f2c14e;
  pointer-events: none;
}
</style>
