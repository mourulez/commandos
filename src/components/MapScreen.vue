<script setup lang="ts">
// «Mapa y objetivos» of the pause menu (ours; the original has them in a notebook): the mission's
// map reduced, with the commandos, the objectives and the way out, and the notebook's hints. The
// game is paused behind it, so the positions are asked for once, on opening.

import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import { bus, type MapPositions, type ObjectiveStatus } from '@/bridge/bus'
import type { MissionTexts } from '@/formats/str'
import MenuShell from './MenuShell.vue'
import MenuText from './MenuText.vue'
import WrappedText from './WrappedText.vue'

const props = defineProps<{
  mission: string
  texts: MissionTexts | undefined
  objectives: readonly ObjectiveStatus[]
}>()
const emit = defineEmits<{ back: [] }>()

// Only the addresses: a mission's map is fetched when this screen shows it.
const maps = import.meta.glob<string>('@assets/missions/*/minimap.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})
const minimap = computed(
  () =>
    Object.entries(maps).find(([path]) =>
      path.endsWith(`/missions/${props.mission}/minimap.webp`),
    )?.[1],
)

/** A picture that does not load is left out: the marks still tell where things are. */
const broken = shallowRef(false)

const positions = shallowRef<MapPositions | null>(null)
const receive = (value: MapPositions) => (positions.value = value)

/** A phrase with no name (a mission without `.OBJETIVOS`) cannot be told apart as met. */
const met = (name: string | null) =>
  props.objectives.some((objective) => objective.name === name && objective.met)
const phrases = computed(() =>
  (props.texts?.objectives ?? []).flatMap(({ id, text }) =>
    text === null ? [] : [{ text, met: met(id) }],
  ),
)

/** Where a point of the map is on its picture. */
function place([x, y]: readonly [number, number]) {
  const { width, height } = positions.value!
  return { left: (100 * x) / width + '%', top: (100 * y) / height + '%' }
}

const back = useTemplateRef<HTMLButtonElement>('back')
const notes = useTemplateRef<HTMLElement>('notes')

/** The arrows scroll the text: there is only one option to go through. */
function onKeydown(event: KeyboardEvent) {
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (!step || !notes.value) return
  event.preventDefault()
  notes.value.scrollTop += step * 48
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, { capture: true })
  bus.on('engine:map-positions', receive)
  bus.emit('ui:map-positions')
  back.value?.focus({ preventScroll: true })
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, { capture: true })
  bus.off('engine:map-positions', receive)
})
</script>

<template>
  <MenuShell v-slot="{ grid }" label="Mapa y objetivos" @escape="emit('back')">
    <div class="screen">
      <div v-if="positions" class="map" :style="{ '--ratio': positions.width / positions.height }">
        <img
          v-if="minimap && !broken"
          :src="minimap"
          alt="Mapa de la misión"
          draggable="false"
          @error="broken = true"
        />
        <span
          v-for="commando in positions.commandos"
          :key="commando.token"
          class="mark commando"
          role="img"
          aria-label="Comando"
          :style="place(commando.at)"
        />
        <span
          v-for="objective in positions.objectives"
          :key="objective.name"
          class="mark objective"
          :class="{ met: met(objective.name) }"
          role="img"
          :aria-label="met(objective.name) ? 'Objetivo cumplido' : 'Objetivo'"
          :style="place(objective.at)"
        />
        <span
          v-if="positions.exit"
          class="mark exit"
          role="img"
          aria-label="Punto de huida"
          :style="place(positions.exit)"
        />
      </div>
      <div class="side">
        <h1 aria-label="Mapa y objetivos">
          <WrappedText text="Mapa y objetivos" :grid="grid" :size="50" />
        </h1>
        <div ref="notes" class="notes">
          <ul class="objectives" aria-label="Objetivos">
            <li v-for="objective in phrases" :key="objective.text" :class="{ met: objective.met }">
              <span
                class="key objective"
                :class="{ met: objective.met }"
                role="img"
                :aria-label="objective.met ? 'Cumplido' : 'Pendiente'"
              />
              <WrappedText :text="objective.text" :grid="grid" :size="34" />
            </li>
            <li v-if="texts?.escape">
              <span class="key exit" aria-hidden="true" />
              <WrappedText :text="texts.escape" :grid="grid" :size="34" />
            </li>
            <li class="legend">
              <span class="key commando" aria-hidden="true" />
              <MenuText text="Comandos" :grid="grid" :size="28" />
            </li>
          </ul>
          <ul class="hints" aria-label="Pistas">
            <li v-for="hint in texts?.hints" :key="hint">
              <WrappedText :text="hint" :grid="grid" :size="30" />
            </li>
          </ul>
        </div>
        <div data-actions class="actions">
          <button ref="back" data-primary type="button" @click="emit('back')">
            <MenuText text="Volver" :grid="grid" />
          </button>
        </div>
      </div>
    </div>
  </MenuShell>
</template>

<style scoped>
.screen {
  --top: max(8px, env(safe-area-inset-top));
  --bottom: max(8px, env(safe-area-inset-bottom));
  position: absolute;
  inset: 0;
  /* What the map is measured against: what is seen, whatever the browser's bars take. */
  container-type: size;
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: max(16px, 40 * var(--px));
  padding: var(--top) max(12px, env(safe-area-inset-right)) var(--bottom)
    max(12px, env(safe-area-inset-left));
}

/* As high as the screen, unless that takes more than its share of the width. */
.map {
  position: relative;
  flex: none;
  align-self: center;
  width: min(58cqw, 100cqh * var(--ratio));
  aspect-ratio: var(--ratio);
  background: #10110b;
  outline: 1px solid rgb(255 255 255 / 0.35);
}

.map img {
  display: block;
  width: 100%;
  height: 100%;
}

.side {
  display: flex;
  flex-direction: column;
  flex: 0 1 calc(760 * var(--px));
  min-width: 0;
  min-height: 0;
  gap: calc(20 * var(--px));
}

h1 {
  margin: 0;
  line-height: 0;
}

/* The only part that moves: the map and the way back stay where they are. */
.notes {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
  scrollbar-width: none;
  /* Level with the title, with room for the corners of the marks. */
  margin-inline: -4px;
  padding-inline: 4px;
}

.notes::-webkit-scrollbar {
  display: none;
}

ul {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.objectives {
  gap: calc(14 * var(--px));
  padding-bottom: calc(20 * var(--px));
  margin-bottom: calc(20 * var(--px));
  border-bottom: 1px solid rgb(255 255 255 / 0.35);
}

.objectives li {
  display: flex;
  align-items: center;
  gap: calc(16 * var(--px));
}

li.met :deep(.wrapped) {
  opacity: 0.55;
}

.hints {
  gap: calc(24 * var(--px));
}

.actions {
  display: flex;
  justify-content: center;
}

.actions button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: min(100%, 413 * var(--px));
  height: max(44px, 80 * var(--px));
}

/* The same shapes on the map and beside their phrase. */
.mark,
.key {
  display: block;
  box-sizing: border-box;
  --size: max(10px, 22 * var(--px));
  width: var(--size);
  height: var(--size);
  flex: none;
}

.mark {
  position: absolute;
  translate: -50% -50%;
}

.commando {
  border: 2px solid #10240a;
  border-radius: 50%;
  background: #7dff5c;
}

.objective {
  --size: max(12px, 26 * var(--px));
  border: 2px solid white;
  background: #e8261b;
  rotate: 45deg;
  scale: 0.85;
}

/* Met: it goes dark, with a tick on it. */
.objective.met {
  background: #30332a;
}

.objective.met::after {
  content: '✓';
  position: absolute;
  inset: -4px;
  display: grid;
  place-items: center;
  rotate: -45deg;
  color: #7dff5c;
  font: bold calc(var(--size) * 1.3) / 1 sans-serif;
}

.exit {
  --size: max(13px, 28 * var(--px));
  background: #ffd21f;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}

/* The commandos are on top: at the start they stand close together. */
.mark.commando {
  --size: max(9px, 18 * var(--px));
  z-index: 1;
}
</style>
<style scoped src="./menuButtons.css"></style>
