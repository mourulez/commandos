<script setup lang="ts">
import PixiCanvas from '@/components/PixiCanvas.vue'
import FullscreenButton from '@/components/FullscreenButton.vue'
import RotateDeviceOverlay from '@/components/RotateDeviceOverlay.vue'
</script>

<template>
  <PixiCanvas />
  <div class="ui-layer">
    <FullscreenButton />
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
  justify-content: flex-end;
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
    max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
}
</style>
