<script setup lang="ts">
import { useGameStore } from '@/stores/game'

const game = useGameStore()
</script>

<template>
  <button
    type="button"
    class="crouch-button"
    :aria-pressed="game.crouched"
    :title="game.crouched ? 'Ponerse de pie' : 'Arrastrarse'"
    @click="game.toggleCrouched()"
  >
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <!-- Standing figure when crawling (what the button does), crawling one when standing. -->
      <g v-if="game.crouched">
        <circle cx="16" cy="6" r="3" />
        <path d="M16 10v9m0-6-5 4m5-4 5 4m-5 2-4 9m4-9 4 9" />
      </g>
      <g v-else>
        <circle cx="25" cy="17" r="3" />
        <path d="M21 19H9l-5 4m17-4-3 5h-6m9-5 3 6" />
      </g>
    </svg>
    <span>{{ game.crouched ? 'De pie' : 'Arrastrarse' }}</span>
  </button>
</template>

<style scoped>
.crouch-button {
  pointer-events: auto;
  position: absolute;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 72px;
  height: 72px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.3);
  border-radius: 50%;
  background: rgb(0 0 0 / 0.5);
  color: #fff;
  font-size: 11px;
  cursor: pointer;
  touch-action: manipulation;
}

.crouch-button[aria-pressed='true'] {
  background: rgb(46 125 50 / 0.75);
  border-color: rgb(255 255 255 / 0.6);
}

.crouch-button:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

svg {
  width: 30px;
  height: 30px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
