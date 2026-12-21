import { watch } from 'vue'

import menuUrl from '@assets/audio/music/menu.wav'
import tens01 from '@assets/audio/music/TENS01.wav'
import tens02 from '@assets/audio/music/TENS02.wav'
import tens03 from '@assets/audio/music/TENS03.wav'
import tens04 from '@assets/audio/music/TENS04.wav'
import tens05 from '@assets/audio/music/TENS05.wav'

// FUN_005948a0 advances once at the end of each intro, independently of the map.
const cues = [tens01, tens02, tens03, tens04, tens05]

export function useMusic(scene: () => 'title' | 'mission' | null, enabled: () => boolean) {
  let cue = -1
  let track: HTMLAudioElement | undefined
  watch(
    [scene, enabled],
    ([current, on], [previous], onCleanup) => {
      if (current !== previous) {
        track = undefined
        if (current === 'mission') cue = (cue + 1) % cues.length
      }
      if (!current || !on || track?.ended) return
      if (!track) {
        track = new Audio(current === 'title' ? menuUrl : cues[cue]!)
        track.loop = current === 'title'
        if (current === 'mission') track.volume = 0.75
      }
      const audio = track
      let active = true

      // Direct level links can reach gameplay before the browser allows audio.
      const gestures = ['click', 'touchend', 'keydown']
      const stopRetry = () => {
        for (const event of gestures) window.removeEventListener(event, play, true)
      }
      const play = () => {
        stopRetry()
        void audio.play().catch((error: unknown) => {
          if (!active) return
          if (error instanceof DOMException && error.name === 'NotAllowedError') {
            for (const event of gestures) window.addEventListener(event, play, true)
          } else {
            console.warn('Music could not be played', error)
          }
        })
      }
      play()
      onCleanup(() => {
        active = false
        stopRetry()
        audio.pause()
      })
    },
    { immediate: true },
  )
}
