<script setup lang="ts">
// The warnings and the defeats (docs/motor/mision.md §4): the simulation waits behind.

import { computed, ref, useTemplateRef, watch } from 'vue'

import type { MissionReport } from '@/bridge/bus'
import type { MissionTexts } from '@/formats/str'
import MenuShell from './MenuShell.vue'
import MenuText from './MenuText.vue'
import MissionMessage from './MissionMessage.vue'
import { useAcceptDelay } from './missionScreen'
import { missionMessage } from './missionTexts'

const props = defineProps<{ report: MissionReport; texts: MissionTexts | undefined }>()
const emit = defineEmits<{ resume: []; restart: []; leave: [] }>()

/**
 * The text of each code. The original has none for the 8 (the first death): the user chose `IAMU`
 * for it, and to offer restarting.
 */
const CODES = {
  1: 'IOK2',
  2: 'ALOL',
  3: 'NOOB',
  4: 'ALMU',
  5: 'NOES',
  6: 'NOES',
  7: 'NOVE',
  8: 'IAMU',
} as const

const title = computed(() => missionMessage(props.texts, 'GOVE'))
const message = computed(() => missionMessage(props.texts, CODES[props.report.code]))
const warning = computed(() => props.report.result === 'warning')

const ready = useAcceptDelay()
const confirming = ref(false)
const primary = useTemplateRef<HTMLButtonElement>('primary')
watch([ready, confirming], () => primary.value?.focus({ preventScroll: true }), { flush: 'post' })
</script>

<template>
  <MenuShell v-slot="{ grid, width }" :label="title" @escape="confirming = false">
    <div class="body" role="alertdialog" :aria-label="title">
      <h1><MenuText :text="confirming ? '¿Reiniciar nivel?' : title" :grid="grid" :size="67" /></h1>
      <MissionMessage v-if="!confirming" :text="message" :grid="grid" :width="width" />
      <div class="actions" data-actions>
        <template v-if="!ready" />
        <template v-else-if="confirming">
          <button type="button" @click="emit('restart')">
            <MenuText text="Reiniciar" :grid="grid" />
          </button>
          <button ref="primary" data-primary type="button" @click="confirming = false">
            <MenuText text="Cancelar" :grid="grid" />
          </button>
        </template>
        <template v-else-if="warning">
          <button ref="primary" data-primary type="button" @click="emit('resume')">
            <MenuText text="Continuar" :grid="grid" />
          </button>
          <button v-if="report.code === 8" type="button" @click="confirming = true">
            <MenuText text="Reiniciar nivel" :grid="grid" />
          </button>
        </template>
        <template v-else>
          <button ref="primary" data-primary type="button" @click="emit('restart')">
            <MenuText text="Reiniciar nivel" :grid="grid" />
          </button>
          <button type="button" @click="emit('leave')">
            <MenuText text="Menú principal" :grid="grid" />
          </button>
        </template>
      </div>
    </div>
  </MenuShell>
</template>

<style scoped src="./fullScreen.css"></style>
<style scoped src="./menuButtons.css"></style>
