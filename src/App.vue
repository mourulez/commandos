<script setup lang="ts">
import PixiCanvas from '@/components/PixiCanvas.vue'
import CrouchButton from '@/components/CrouchButton.vue'
import DebugPanel from '@/components/DebugPanel.vue'
import FullscreenButton from '@/components/FullscreenButton.vue'
import RotateDeviceOverlay from '@/components/RotateDeviceOverlay.vue'
import SquadPortraits from '@/components/SquadPortraits.vue'
</script>

<template>
  <PixiCanvas />
  <div class="ui-layer">
    <DebugPanel />
    <FullscreenButton />
    <CrouchButton />
    <SquadPortraits />
  </div>
  <RotateDeviceOverlay />
</template>

<style scoped>
/* Sits over the canvas without eating its input: only controls opt back in. */
.ui-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
    max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
}
</style>
