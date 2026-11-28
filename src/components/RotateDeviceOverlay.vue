<template>
  <div class="rotate-overlay">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </svg>
    <p>Gira el dispositivo</p>
  </div>
</template>

<style scoped>
.rotate-overlay {
  display: none;
}

/* Fallback for browsers that cannot lock orientation. Touch devices only, so a tall
   desktop window is not blocked. */
@media (orientation: portrait) and (pointer: coarse) {
  .rotate-overlay {
    pointer-events: auto;
    position: fixed;
    inset: 0;
    z-index: 100;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
    background: #16181d;
    color: #fff;
    text-align: center;
  }
}

svg {
  width: 64px;
  height: 64px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  transform: rotate(-90deg);
  animation: rotate-hint 2s ease-in-out infinite;
}

p {
  margin: 0;
  font-size: 18px;
}

@keyframes rotate-hint {
  0%,
  30% {
    transform: rotate(0deg);
  }
  60%,
  100% {
    transform: rotate(-90deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  svg {
    animation: none;
  }
}
</style>
