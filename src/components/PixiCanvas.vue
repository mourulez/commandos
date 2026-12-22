<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef } from 'vue'

import { bus } from '@/bridge/bus'
import { createEngine, type Engine } from '@/engine'

const host = useTemplateRef<HTMLDivElement>('host')

// Plain variables on purpose: nothing from Pixi may become reactive.
let starting: Promise<Engine> | null = null
let unmounted = false

onMounted(async () => {
  const el = host.value
  if (!el) return
  starting = createEngine(el)
  let engine: Engine
  try {
    engine = await starting
  } catch (error) {
    if (unmounted) return
    // Without an engine nobody else reports it, and the loading screen would never end.
    console.error('The engine could not start', error)
    bus.emit('engine:map-error', {
      message: error instanceof Error ? error.message : String(error),
    })
    return
  }
  // Unmounted while init was pending: onUnmounted destroys it, never attach the canvas.
  if (unmounted) return
  el.appendChild(engine.canvas)
})

onUnmounted(() => {
  unmounted = true
  // destroy() throws if init has not finished, so always wait for it first.
  // A rejected init has already been reported by onMounted.
  starting?.then(
    (engine) => engine.destroy(),
    () => {},
  )
})
</script>

<template>
  <div ref="host" class="pixi-host" />
</template>

<style scoped>
.pixi-host {
  position: absolute;
  inset: 0;
  overflow: hidden;
  touch-action: none;
  overscroll-behavior: none;
}

.pixi-host :deep(canvas) {
  display: block;
  touch-action: none;
  overscroll-behavior: none;
}
</style>
