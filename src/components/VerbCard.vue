<script setup lang="ts">
import { computed } from 'vue'

import type { VerbEntry } from '@/bridge/bus'
import ui from '@assets/ui/ui.json'
import frameUrl from '@assets/ui/marco-verbo.png'
import { useSharpImage } from './sharp'
import { iconSrcset, VERB_LABELS } from './verbs'

const props = defineProps<{
  verb: VerbEntry
  /** CSS pixels per pixel of the frame: the portraits' too (`stackScale`). */
  scale: number
}>()
const emit = defineEmits<{ press: [] }>()

const iconUrls = import.meta.glob<string>('@assets/ui/verbs/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
const urlOf = (file: string) =>
  Object.entries(iconUrls).find(([path]) => path.endsWith(`/${file}`))?.[1]

const frame = ui.verbs.frame
const files = computed(
  () =>
    (ui.verbs.icons as Record<string, { width: number; file: string }[]>)[props.verb.icon] ?? [],
)
const srcset = computed(() => iconSrcset(files.value, urlOf))
const label = computed(() => VERB_LABELS[props.verb.id] ?? props.verb.id)
// The frame at any scale, fractional too: sharp bilinear (sharp.ts).
const { src: frameSrc, sharp: frameSharp } = useSharpImage(
  () => frameUrl,
  () => props.scale,
)

// Geometry, in CSS pixels.
const px = (pixels: number) => `${pixels * props.scale}px`
const cardStyle = computed(() => ({ width: px(frame.width), height: px(frame.height) }))
const windowStyle = computed(() => ({
  left: px(frame.window.x),
  top: px(frame.window.y),
  width: px(frame.window.width),
  height: px(frame.window.height),
}))
/** The browser picks the icon's file for this many CSS px: the window's width. */
const sizes = computed(() => px(frame.window.width))
</script>

<template>
  <button
    type="button"
    class="verb-card"
    :class="{ armed: verb.armed }"
    :style="cardStyle"
    :aria-pressed="verb.kind === 'immediate' ? undefined : verb.armed"
    :aria-label="verb.count === null ? label : `${label}, ${verb.count}`"
    :title="label"
    @click="emit('press')"
    @contextmenu.prevent
  >
    <span class="window" :style="windowStyle">
      <img v-if="srcset" class="icon" :srcset="srcset" :sizes="sizes" alt="" draggable="false" />
      <span v-if="verb.count !== null" class="count">{{ verb.count }}</span>
    </span>
    <img
      class="frame"
      :class="{ sharp: frameSharp }"
      :src="frameSrc ?? frameUrl"
      alt=""
      draggable="false"
    />
  </button>
</template>

<style scoped>
.verb-card {
  pointer-events: auto;
  position: relative;
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

.verb-card:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.window,
.frame {
  position: absolute;
  display: block;
}

.window {
  overflow: hidden;
  background: #000;
}

/* The icon is a photo-like reduction of the original: smoothed. The frame is pixel art. */
.icon {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: auto;
}

.frame {
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  image-rendering: pixelated;
}

/* A sharp copy (sharp.ts): the browser shrinks it the rest of the way, smoothed. */
.frame.sharp {
  image-rendering: auto;
}

/* The counter, in the top-right corner of the window. */
.count {
  position: absolute;
  top: 1px;
  right: 3px;
  color: #fff;
  font:
    700 12px/1 system-ui,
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
  box-shadow: inset 0 0 0 2px #f2c14e;
  pointer-events: none;
}
</style>
