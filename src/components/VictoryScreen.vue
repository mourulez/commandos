<script setup lang="ts">
// PROVISIONAL: only the text of the victory, until FLU-02.2 puts the score screen here.

import { useTemplateRef, watch } from 'vue'

import type { MissionTexts } from '@/formats/str'
import MenuShell from './MenuShell.vue'
import MenuText from './MenuText.vue'
import MissionMessage from './MissionMessage.vue'
import { useAcceptDelay } from './missionScreen'
import { missionMessage } from './missionTexts'

defineProps<{ texts: MissionTexts | undefined }>()
const emit = defineEmits<{ restart: []; leave: [] }>()

const ready = useAcceptDelay()
const primary = useTemplateRef<HTMLButtonElement>('primary')
watch(ready, () => primary.value?.focus({ preventScroll: true }), { flush: 'post' })
</script>

<template>
  <MenuShell v-slot="{ grid, width }" label="Victoria">
    <div class="body" role="alertdialog" aria-label="Victoria">
      <MissionMessage :text="missionMessage(texts, 'IOK2')" :grid="grid" :width="width" />
      <div class="actions" data-actions>
        <template v-if="ready">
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
