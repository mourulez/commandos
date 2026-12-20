import { watch } from 'vue'

import menuUrl from '@assets/audio/music/menu.wav'

/** One track for the menus, independent of the mission's Web Audio mix. */
export function useMenuMusic(enabled: () => boolean) {
  watch(
    enabled,
    (on, _, onCleanup) => {
      if (!on) return
      const track = new Audio(menuUrl)
      track.loop = true
      let active = true

      // On browsers blocking autoplay, retry on a gesture while the menu is still open.
      const play = () => {
        void track.play().catch((error: unknown) => {
          if (!active) return
          if (error instanceof DOMException && error.name === 'NotAllowedError') {
            window.addEventListener('click', play, { once: true })
          } else {
            console.warn('Menu music could not be played', error)
          }
        })
      }
      play()
      onCleanup(() => {
        active = false
        window.removeEventListener('click', play)
        track.pause()
      })
    },
    { immediate: true },
  )
}
