<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

import { bus, LONG_PRESS_MS, type SquadMember } from '@/bridge/bus'
import ui from '@assets/ui/ui.json'
import barUrl from '@assets/ui/sangre.png'
import { barHeight, barScale, portraitScale, portraitUrl } from './portraitImages'
import { useSharpImage } from './sharp'
import {
  activationMs,
  CARD_GAP,
  CARD_SIZE,
  COMMANDO_LABELS,
  energyBarRows,
  portraitFrame,
} from './squad'
import './stackCard.css'

const props = defineProps<{
  member: SquadMember
  /** CSS pixels per logical pixel of the card. */
  scale: number
}>()
const emit = defineEmits<{ select: [add: boolean] }>()

const label = computed(() => COMMANDO_LABELS[props.member.name] ?? props.member.name)

// Sharp bilinear uses the enlarged artwork's scale, independently of the card's scale.
const { src: portraitSrc, sharp: portraitSharp } = useSharpImage(
  () => portraitUrl(props.member.name),
  () => portraitScale(props.scale),
)
const { src: barSrc, sharp: barSharp } = useSharpImage(
  () => barUrl,
  () => barScale(props.scale),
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
const cardStyle = computed(() => ({
  width: px(ui.frame.width),
  height: px(CARD_SIZE),
  gap: px(CARD_GAP),
}))
const portraitStyle = computed(() => ({
  width: px(CARD_SIZE),
  backgroundImage: portraitSrc.value ? `url(${portraitSrc.value})` : 'none',
  backgroundSize: `${ui.portraits.frames * 100}% 100%`,
  backgroundPosition: `${(frame.value * 100) / (ui.portraits.frames - 1)}% 0`,
}))
const trackStyle = computed(() => ({
  height: px(barHeight),
  borderRadius: px(4),
}))
const barRows = computed(() =>
  energyBarRows(props.member.energy, props.member.maxEnergy, ui.bar.height),
)
const barStyle = computed(() => ({
  backgroundImage: `url(${barSrc.value ?? barUrl})`,
  // Reveal the original bitmap from the bottom without stretching the remaining rows.
  clipPath: `inset(${100 * (1 - barRows.value / ui.bar.height)}% 0 0)`,
}))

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
bus.on('ui:pause-menu', stopPress)
onUnmounted(() => {
  bus.off('ui:pause-menu', stopPress)
  stopPress()
})
</script>

<template>
  <button
    type="button"
    class="stack-card portrait-card"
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
    <span class="stack-frame portrait" :class="{ sharp: portraitSharp }" :style="portraitStyle" />
    <span class="stack-frame energy" :style="trackStyle">
      <span v-if="barRows > 0" class="bar" :class="{ sharp: barSharp }" :style="barStyle" />
    </span>
  </button>
</template>

<style scoped>
.portrait-card {
  display: flex;
  align-items: center;
  touch-action: none;
}

.portrait {
  background-repeat: no-repeat;
  image-rendering: pixelated;
}

.energy {
  flex: 1;
}

.bar {
  position: absolute;
  inset: 0;
  background-size: 100% 100%;
  image-rendering: pixelated;
  filter: brightness(1.6);
}

/* A sharp copy (sharp.ts): the browser shrinks it the rest of the way, smoothed. */
.portrait.sharp,
.bar.sharp {
  image-rendering: auto;
}
</style>
