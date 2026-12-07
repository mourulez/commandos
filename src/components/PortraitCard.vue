<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

import { LONG_PRESS_MS, type SquadMember } from '@/bridge/bus'
import ui from '@assets/ui/ui.json'
import frameUrl from '@assets/ui/marco.png'
import barUrl from '@assets/ui/sangre.png'
import { useSharpImage } from './sharp'
import { activationMs, COMMANDO_LABELS, energyBarRows, portraitFrame } from './squad'

const props = defineProps<{
  member: SquadMember
  /** CSS pixels per pixel of the portrait and the frame (the game drew both at 1:1). */
  scale: number
}>()
const emit = defineEmits<{ select: [add: boolean] }>()

const portraitUrls = import.meta.glob<string>('@assets/ui/portraits/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
const portraitUrl = computed(() => {
  const file = (ui.portraits.files as Record<string, string>)[props.member.name]
  if (!file) return null
  return Object.entries(portraitUrls).find(([path]) => path.endsWith(`/${file}`))?.[1] ?? null
})

const label = computed(() => COMMANDO_LABELS[props.member.name] ?? props.member.name)

// The pixel art at any scale, fractional too: sharp bilinear (sharp.ts).
const { src: frameSrc, sharp: frameSharp } = useSharpImage(
  () => frameUrl,
  () => props.scale,
)
const { src: portraitSrc, sharp: portraitSharp } = useSharpImage(
  () => portraitUrl.value,
  () => props.scale,
)
const { src: barSrc, sharp: barSharp } = useSharpImage(
  () => barUrl,
  () => props.scale,
)
const dead = computed(() => props.member.maxEnergy > 0 && props.member.energy <= 0)

// The animation when it is selected: the time since then, ticking until the animation is over.
const sinceSelected = ref(0)
let selectedAt = 0
let raf = 0
const tick = (now: number) => {
  sinceSelected.value = now - selectedAt
  raf =
    sinceSelected.value < activationMs(ui.portraits.activation) ? requestAnimationFrame(tick) : 0
}
watch(
  () => props.member.selected,
  (selected) => {
    cancelAnimationFrame(raf)
    raf = 0
    sinceSelected.value = 0
    if (!selected) return
    selectedAt = performance.now()
    raf = requestAnimationFrame(tick)
  },
  { immediate: true },
)
onUnmounted(() => cancelAnimationFrame(raf))
const frame = computed(() =>
  portraitFrame(ui.portraits, {
    dead: dead.value,
    selected: props.member.selected,
    sinceSelected: sinceSelected.value,
  }),
)

// Geometry, in CSS pixels.
const px = (pixels: number) => `${pixels * props.scale}px`
const size = ui.portraits.size
const cardStyle = computed(() => ({ width: px(ui.frame.width), height: px(ui.frame.height) }))
const portraitStyle = computed(() => {
  // The portrait fills the frame's window exactly: 38×38.
  const { window } = ui.frame
  return {
    left: px(window.x),
    top: px(window.y),
    width: px(window.width),
    height: px(window.height),
    backgroundImage: portraitSrc.value ? `url(${portraitSrc.value})` : 'none',
    backgroundSize: `${px(ui.portraits.frames * size)} ${px(size)}`,
    backgroundPosition: `${px(-frame.value * size)} 0`,
  }
})
const barRows = computed(() =>
  energyBarRows(props.member.energy, props.member.maxEnergy, ui.bar.height),
)
const barStyle = computed(() => {
  const slot = ui.frame.bar
  return {
    left: px(slot.x),
    top: px(slot.y + slot.height * (1 - barRows.value / ui.bar.height)),
    width: px(slot.width),
    height: px((slot.height * barRows.value) / ui.bar.height),
    backgroundImage: `url(${barSrc.value ?? barUrl})`,
    // The bitmap fills the slot; only its bottom rows show (FUN_0060c670).
    backgroundSize: `100% ${px(slot.height)}`,
  }
})

// A short press selects only this one; one held LONG_PRESS_MS adds it, at once, while still held.
const SLOP = 12
let press: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null
const stopPress = () => {
  if (press) clearTimeout(press.timer)
  press = null
}
function onPointerDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  stopPress()
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {
    // Already gone: the release may not arrive here, the timer still adds it.
  }
  const timer = setTimeout(() => {
    press = null
    emit('select', true)
  }, LONG_PRESS_MS)
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, timer }
}
function onPointerMove(e: PointerEvent) {
  if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP)
    stopPress()
}
function onPointerUp(e: PointerEvent) {
  if (press?.id !== e.pointerId) return
  stopPress()
  emit('select', false)
}
onUnmounted(stopPress)
</script>

<template>
  <button
    type="button"
    class="portrait-card"
    :class="{ selected: member.selected, dead }"
    :style="cardStyle"
    :aria-pressed="member.selected"
    :aria-label="`${label}, energía ${member.energy} de ${member.maxEnergy}`"
    :title="`${label} · energía ${member.energy}/${member.maxEnergy}`"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="stopPress"
    @contextmenu.prevent
    @keydown.enter.prevent="emit('select', $event.shiftKey)"
    @keydown.space.prevent="emit('select', $event.shiftKey)"
  >
    <span class="portrait" :class="{ sharp: portraitSharp }" :style="portraitStyle" />
    <img
      class="frame"
      :class="{ sharp: frameSharp }"
      :src="frameSrc ?? frameUrl"
      alt=""
      draggable="false"
    />
    <span v-if="barRows > 0" class="bar" :class="{ sharp: barSharp }" :style="barStyle" />
  </button>
</template>

<style scoped>
.portrait-card {
  pointer-events: auto;
  position: relative;
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

.portrait-card:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.portrait,
.bar,
.frame {
  position: absolute;
  display: block;
}

.portrait {
  background-repeat: no-repeat;
  image-rendering: pixelated;
}

.frame {
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  image-rendering: pixelated;
}

.bar {
  background-repeat: no-repeat;
  background-position: bottom;
  image-rendering: pixelated;
}

/* A sharp copy (sharp.ts): the browser shrinks it the rest of the way, smoothed. */
.portrait.sharp,
.frame.sharp,
.bar.sharp {
  image-rendering: auto;
}
</style>
