// The size of the two stacks, portraits and verbs: one scale for both, from the viewport and its
// safe area. Each component that uses it listens to resizes on its own; both get the same value.

import { computed, onMounted, onUnmounted, ref, type ComputedRef } from 'vue'

import ui from '@assets/ui/ui.json'
import { useSquadStore } from '@/stores/squad'
import { MOST_VERBS, stackScale, type ViewportInfo } from './squad'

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
export function useStackScale(): ComputedRef<number> {
  const squad = useSquadStore()
  const screen = ref(readScreen())
  const onResize = () => (screen.value = readScreen())
  onMounted(() => window.addEventListener('resize', onResize))
  onUnmounted(() => window.removeEventListener('resize', onResize))
  return computed(() => {
    const s = screen.value
    const height = s.height - Math.max(STACK_EDGE, s.insetTop) - Math.max(STACK_EDGE, s.insetBottom)
    return stackScale(s, [
      { count: MOST_VERBS, cardHeight: ui.verbs.frame.height, available: height },
      {
        count: squad.members.length,
        cardHeight: ui.frame.height,
        available: height - TOOLBAR_ROOM,
      },
    ])
  })
}
