import { onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'

import menuUrl from '@assets/audio/music/menu.wav'
import failure1 from '@assets/audio/music/FRACASO1.wav'
import failure2 from '@assets/audio/music/FRACASO2.wav'
import failure3 from '@assets/audio/music/FRACASO3.wav'
import tens01 from '@assets/audio/music/TENS01.wav'
import tens02 from '@assets/audio/music/TENS02.wav'
import tens03 from '@assets/audio/music/TENS03.wav'
import tens04 from '@assets/audio/music/TENS04.wav'
import tens05 from '@assets/audio/music/TENS05.wav'
import { useMissionPreload } from './missionPreload'

// FUN_005948a0 advances once at the end of each intro, independently of the map.
const cues = [tens01, tens02, tens03, tens04, tens05]
// FUN_00573830: the music of the warnings and defeats, by turns.
const failures = [failure1, failure2, failure3]
const gestures = ['click', 'touchend', 'keydown'] as const

export function useMusic(
  scene: () => 'title' | 'mission' | null,
  enabled: () => boolean,
  /**
   * The warning or defeat on screen, or null: each one starts the next of its tracks, which plays
   * once, apart from the mission's (that one keeps its place).
   */
  failure: { screen: () => object | null; enabled: () => boolean },
) {
  const unlocked = ref(false)
  function unlock(event: Event) {
    if (!event.isTrusted) return
    // Let the button's click change scenes first, so starting a game doesn't play a menu fragment.
    if (
      event.type === 'touchend' &&
      event.target instanceof Element &&
      event.target.closest('button:enabled')
    )
      return
    unlocked.value = true
  }

  // Register after the menu's keyboard handler so Enter can start the mission first.
  // Remember gestures even during loading or with music off.
  onMounted(() => {
    watchEffect((onCleanup) => {
      if (unlocked.value) return
      for (const event of gestures) window.addEventListener(event, unlock)
      onCleanup(() => {
        for (const event of gestures) window.removeEventListener(event, unlock)
      })
    })
  })

  let cue = -1
  let track: HTMLAudioElement | undefined
  let prepared: Blob | undefined
  let trackUrl: string | undefined
  // Fetch the entire WAV before play. Waiting for media playback here would block
  // a direct level URL on browsers that require a gesture first.
  useMissionPreload(async () => {
    const response = await fetch(cues[(cue + 1) % cues.length]!)
    if (!response.ok) throw new Error(`Mission music: HTTP ${response.status}`)
    prepared = await response.blob()
  })
  function releaseTrack() {
    if (trackUrl) URL.revokeObjectURL(trackUrl)
    trackUrl = undefined
    track = undefined
  }
  onUnmounted(releaseTrack)

  // Plays while the watcher lives; a blocked play waits for the next gesture.
  function play(audio: HTMLAudioElement, onCleanup: (stop: () => void) => void) {
    let active = true
    void audio.play().catch((error: unknown) => {
      if (!active) return
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        unlocked.value = false
      } else {
        console.warn('Music could not be played', error)
      }
    })
    onCleanup(() => {
      active = false
      if (!audio.paused) audio.pause()
    })
  }

  let turn = -1
  let failureTrack: HTMLAudioElement | undefined
  watch(
    [failure.screen, failure.enabled, unlocked],
    ([screen, on, ready], [previous], onCleanup) => {
      if (screen !== previous) {
        failureTrack = undefined
        if (screen) turn = (turn + 1) % failures.length
      }
      if (!screen || !ready || !on || failureTrack?.ended) return
      if (!failureTrack) {
        failureTrack = new Audio(failures[turn]!)
        failureTrack.volume = 0.75
      }
      play(failureTrack, onCleanup)
    },
    { immediate: true },
  )
  watch(
    [scene, enabled, unlocked],
    ([current, on, ready], [previous], onCleanup) => {
      if (current !== previous) {
        releaseTrack()
        if (current === 'mission') {
          cue = (cue + 1) % cues.length
          if (prepared) trackUrl = URL.createObjectURL(prepared)
        }
        prepared = undefined
      }
      if (!ready || !current || !on || track?.ended) return
      if (!track) {
        track = new Audio(current === 'title' ? menuUrl : (trackUrl ?? cues[cue]!))
        track.loop = current === 'title'
        if (current === 'mission') track.volume = 0.75
      }
      play(track, onCleanup)
    },
    { immediate: true },
  )
}
