// The size of the two stacks, portraits and verbs: one scale for both, from the viewport and its
// safe area. Each component that uses it listens to resizes on its own; both get the same value.

import { computed, onMounted, onUnmounted, ref } from 'vue'

import { useSquadStore } from '@/stores/squad'
import { useVerbsStore } from '@/stores/verbs'
import { CARD_GAP, MOST_VERBS, stackScale, type ViewportInfo } from './squad'

/** CSS px available for the artwork, after both fixed 1px edges of .stack-frame. */
export function frameInterior(size: number, scale: number): number {
  return size * scale - 2
}

/** The stacks' margin from the screen's edges, CSS px, or the safe area's where it is larger. */
export const STACK_EDGE = 12
/** What the portraits leave free at the top: the toolbar's buttons (44 px) and a gap. */
export const TOOLBAR_ROOM = 44 + 12

/** The viewport, with its top and bottom safe-area insets (CSS px). */
interface Screen extends ViewportInfo {
  insetTop: number
  insetBottom: number
}

/** `env(safe-area-inset-*)` as the browser resolves them: read off a probe element. */
function readInsets(): { top: number; bottom: number } {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const insets = {
    top: parseFloat(style.paddingTop) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
  }
  probe.remove()
  return insets
}

function readScreen(): Screen {
  const insets = readInsets()
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    pixelRatio: window.devicePixelRatio || 1,
    coarse: matchMedia('(pointer: coarse)').matches,
    insetTop: insets.top,
    insetBottom: insets.bottom,
  }
}

/**
 * CSS px per pixel of the cards (`stackScale`): the verbs' column has room for MOST_VERBS between
 * its margins; the portraits', for the mission's commandos under the toolbar.
 */
export function useStackLayout() {
  const squad = useSquadStore()
  const verbs = useVerbsStore()
  const screen = ref(readScreen())
  const onResize = () => (screen.value = readScreen())
  onMounted(() => window.addEventListener('resize', onResize))
  onUnmounted(() => window.removeEventListener('resize', onResize))
  return computed(() => {
    const s = screen.value
    const height = s.height - Math.max(STACK_EDGE, s.insetTop) - Math.max(STACK_EDGE, s.insetBottom)
    const scale = stackScale(s, [
      { count: Math.max(MOST_VERBS, verbs.entries.length), available: height },
      { count: squad.members.length, available: height - TOOLBAR_ROOM },
    ])
    return { scale, gap: `${CARD_GAP * scale}px` }
  })
}
