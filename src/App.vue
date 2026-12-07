<script setup lang="ts">
import PixiCanvas from '@/components/PixiCanvas.vue'
import DebugPanel from '@/components/DebugPanel.vue'
import FullscreenButton from '@/components/FullscreenButton.vue'
import RotateDeviceOverlay from '@/components/RotateDeviceOverlay.vue'
import SquadPortraits from '@/components/SquadPortraits.vue'
import VerbStack from '@/components/VerbStack.vue'
</script>

<template>
  <PixiCanvas />
  <div class="ui-layer">
    <DebugPanel />
    <SquadPortraits />
    <!-- The fullscreen button at the top, the verbs at the bottom: one column, centred. -->
    <div class="right-column">
      <FullscreenButton />
      <VerbStack />
    </div>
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

/* The right-hand column, inside the safe area like the portraits' stack on the left. */
.right-column {
  position: absolute;
  top: max(16px, env(safe-area-inset-top));
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
}
</style>
