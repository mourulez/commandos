<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'

import { useUiStore } from '@/stores/ui'
import FullscreenButton from './FullscreenButton.vue'
import MenuShell from './MenuShell.vue'
import MenuText from './MenuText.vue'

const props = defineProps<{
  screen: 'title' | 'pause' | 'loading' | 'error'
  autoPaused: boolean
  /** Back from «Jugar misión»: its option takes the focus again. */
  focusMissions?: boolean
  /** Back from «Mapa y objetivos»: the same for its option. */
  focusMap?: boolean
}>()
const emit = defineEmits<{
  start: []
  missions: []
  map: []
  resume: []
  restart: []
  leave: []
}>()
const ui = useUiStore()
const version =
  document.querySelector<HTMLMetaElement>('meta[name="game-version"]')?.content ?? '0.000'
const submenu = ref<'restart' | 'leave' | 'options' | null>(null)
const actions = useTemplateRef<HTMLDivElement>('actions')
const primary = useTemplateRef<HTMLButtonElement>('primary')

watch(
  submenu,
  (current, previous) => {
    const target = current
      ? primary.value
      : actions.value?.querySelector<HTMLButtonElement>(`[data-opens="${previous}"]`)
    target?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

function onEscape() {
  if (submenu.value) submenu.value = null
  else if (props.screen === 'pause' && !props.autoPaused) emit('resume')
}

onMounted(() => {
  const from = props.focusMap ? 'map' : props.focusMissions ? 'missions' : null
  const option = from && actions.value?.querySelector<HTMLButtonElement>(`[data-opens="${from}"]`)
  if (option) option.focus({ preventScroll: true })
  else if (props.screen !== 'title') primary.value?.focus({ preventScroll: true })
})

const title = computed(() => {
  if (submenu.value === 'options') return 'Opciones'
  if (submenu.value === 'leave') return '¿Salir al menú?'
  if (props.screen !== 'pause') return 'Menú principal'
  return submenu.value === 'restart' ? '¿Reiniciar nivel?' : 'Pausa'
})
</script>

<template>
  <MenuShell
    v-slot="{ grid }"
    :label="screen === 'pause' ? 'Pausa' : 'Commandos'"
    @escape="onEscape"
  >
    <h1><MenuText :text="title" :grid="grid" :size="67" /></h1>
    <div
      ref="actions"
      data-actions
      class="actions"
      :class="{ 'pause-actions': screen === 'pause' && !submenu }"
    >
      <p v-if="screen === 'loading'" role="status">
        <MenuText text="Cargando misión…" :grid="grid" />
      </p>
      <template v-else-if="screen === 'error'">
        <p role="alert"><MenuText text="Error de carga" :grid="grid" /></p>
        <button ref="primary" data-primary type="button" @click="emit('restart')">
          <MenuText text="Reintentar" :grid="grid" />
        </button>
      </template>
      <template v-else-if="submenu === 'restart' || submenu === 'leave'">
        <p v-if="submenu === 'leave'">
          <MenuText text="Se perderá el progreso" :grid="grid" :size="34" />
        </p>
        <button v-if="submenu === 'leave'" type="button" @click="emit('leave')">
          <MenuText text="Salir al menú" :grid="grid" />
        </button>
        <button v-else type="button" @click="emit('restart')">
          <MenuText text="Reiniciar" :grid="grid" />
        </button>
        <button ref="primary" data-primary type="button" @click="submenu = null">
          <MenuText text="Cancelar" :grid="grid" />
        </button>
      </template>
      <template v-else-if="submenu === 'options'">
        <button
          ref="primary"
          data-primary
          type="button"
          role="switch"
          aria-label="Música"
          :aria-checked="ui.musicEnabled"
          @click="ui.musicEnabled = !ui.musicEnabled"
        >
          <MenuText :text="ui.musicEnabled ? 'Música ON' : 'Música OFF'" :grid="grid" />
        </button>
        <button
          type="button"
          role="switch"
          aria-label="Sonidos"
          :aria-checked="ui.soundsEnabled"
          @click="ui.soundsEnabled = !ui.soundsEnabled"
        >
          <MenuText :text="ui.soundsEnabled ? 'Sonidos ON' : 'Sonidos OFF'" :grid="grid" />
        </button>
        <button type="button" @click="submenu = null">
          <MenuText text="Volver" :grid="grid" />
        </button>
      </template>
      <template v-else>
        <button
          v-if="screen === 'title'"
          ref="primary"
          data-primary
          type="button"
          @click="emit('start')"
        >
          <MenuText text="Nueva partida" :grid="grid" />
        </button>
        <button
          v-if="screen === 'title'"
          data-opens="missions"
          type="button"
          @click="emit('missions')"
        >
          <MenuText text="Jugar misión" :grid="grid" />
        </button>
        <button
          v-if="screen !== 'title'"
          ref="primary"
          data-primary
          type="button"
          @click="emit('resume')"
        >
          <MenuText text="Continuar" :grid="grid" />
        </button>
        <button v-if="screen === 'pause'" data-opens="map" type="button" @click="emit('map')">
          <MenuText text="Mapa y objetivos" :grid="grid" />
        </button>
        <button v-if="screen === 'pause'" type="button" disabled>
          <MenuText text="Guardar partida" :grid="grid" />
        </button>
        <button type="button" disabled><MenuText text="Cargar partida" :grid="grid" /></button>
        <button data-opens="options" type="button" @click="submenu = 'options'">
          <MenuText text="Opciones" :grid="grid" />
        </button>
        <template v-if="screen === 'pause'">
          <button data-opens="restart" type="button" @click="submenu = 'restart'">
            <MenuText text="Reiniciar nivel" :grid="grid" />
          </button>
          <button data-opens="leave" type="button" @click="submenu = 'leave'">
            <MenuText text="Menú principal" :grid="grid" />
          </button>
        </template>
      </template>
    </div>
    <div v-if="(screen === 'title' || screen === 'pause') && !submenu" class="fullscreen">
      <FullscreenButton />
    </div>
    <div class="version" :aria-label="'Versión ' + version">
      <MenuText :text="version" :grid="grid" :size="26" />
    </div>
  </MenuShell>
</template>

<style scoped>
.fullscreen {
  position: absolute;
  top: max(12px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
}

h1 {
  position: absolute;
  top: calc(50% - 274 * var(--px));
  inset-inline: 0;
  display: flex;
  justify-content: center;
  pointer-events: none;
  margin: 0;
  line-height: 0;
}

.actions {
  position: absolute;
  top: calc(50% - 158 * var(--px));
  inset-inline: 0;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: min(100%, 630 * var(--px));
  height: calc(375 * var(--px));
}

.actions > * {
  display: flex;
  align-items: center;
  justify-content: center;
  width: max-content;
  min-width: calc(413 * var(--px));
  flex: 1;
  max-height: max(44px, 94 * var(--px));
  min-height: 0;
  margin: 0;
}

/* Room for seven independent 44px targets; on a short screen, in two columns (below). */
.pause-actions {
  top: calc(50% - 211 * var(--px));
  height: min(74%, max(308px, 510 * var(--px)));
}

/* Seven 44px targets do not fit under the title: down the first column, then the second. */
@media (max-height: 479px) {
  .pause-actions {
    display: grid;
    grid-auto-flow: column;
    grid-template-rows: repeat(4, max(44px, 94 * var(--px)));
    grid-auto-columns: max-content;
    align-items: stretch;
    justify-content: center;
    align-content: center;
    column-gap: calc(90 * var(--px));
    width: 100%;
  }
}

.menu:has(.pause-actions) h1 {
  top: calc(50% - 334 * var(--px));
}

.version {
  position: absolute;
  bottom: max(12px, env(safe-area-inset-bottom));
  right: max(12px, env(safe-area-inset-right));
  opacity: 0.75;
  line-height: 0;
}
</style>
<style scoped src="./menuButtons.css"></style>
