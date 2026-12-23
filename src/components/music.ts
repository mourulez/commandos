import { onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'

import menuUrl from '@assets/audio/music/menu.wav'
import failure1 from '@assets/audio/music/FRACASO1.wav'
import failure2 from '@assets/audio/music/FRACASO2.wav'
import failure3 from '@assets/audio/music/FRACASO3.wav'
import victory1 from '@assets/audio/music/FELIZ1.wav'
import victory2 from '@assets/audio/music/FELIZ2.wav'
import victory3 from '@assets/audio/music/FELIZ3.wav'
import tens01 from '@assets/audio/music/TENS01.wav'
import tens02 from '@assets/audio/music/TENS02.wav'
import tens03 from '@assets/audio/music/TENS03.wav'
import tens04 from '@assets/audio/music/TENS04.wav'
import tens05 from '@assets/audio/music/TENS05.wav'
import { bus } from '@/bridge/bus'
import { useMissionPreload } from './missionPreload'

// FUN_005948a0 advances once at the end of each intro, independently of the map.
const cues = [tens01, tens02, tens03, tens04, tens05]
// FUN_00573830: the music of the warnings and defeats, and of the victory, each by turns.
const failures = [failure1, failure2, failure3]
const victories = [victory1, victory2, victory3]
const gestures = ['click', 'touchend', 'keydown'] as const

export function useMusic(
  scene: () => 'title' | 'mission' | null,
  enabled: () => boolean,
  /**
   * The warning or end on screen, or null: each one starts the next of its tracks, which plays
   * once (AIL_set_stream_loop_count 1), apart from the mission's (that one keeps its place).
   */
  end: { screen: () => { result: string } | null; enabled: () => boolean },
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

  // The tracks of the ends are fetched once the game is running, without holding its start. One
  // that has not arrived is streamed.
  const fetched = new Map<string, string>()
  let fetching = false
  let gone = false
  async function fetchEnds() {
    if (fetching) return
    fetching = true
    for (const url of [...failures, ...victories]) {
      try {
        const response = await fetch(url)
        if (!response.ok) continue
        const blob = await response.blob()
        if (gone) return
        fetched.set(url, URL.createObjectURL(blob))
      } catch {
        // It will be streamed.
      }
    }
  }
  const onLoaded = () => void fetchEnds()
  bus.on('engine:map-loaded', onLoaded)
  onUnmounted(() => {
    gone = true
    bus.off('engine:map-loaded', onLoaded)
    for (const url of fetched.values()) URL.revokeObjectURL(url)
  })

  const turns = { failure: -1, victory: -1 }
  let endTrack: HTMLAudioElement | undefined
  let endUrl = ''
  watch(
    [end.screen, end.enabled, unlocked],
    ([screen, on, ready], [previous], onCleanup) => {
      if (screen !== previous) {
        endTrack = undefined
        if (screen) {
          const kind = screen.result === 'won' ? 'victory' : 'failure'
          turns[kind] = (turns[kind] + 1) % 3
          endUrl = (kind === 'victory' ? victories : failures)[turns[kind]]!
        }
      }
      if (!screen || !ready || !on || endTrack?.ended) return
      if (!endTrack) {
        endTrack = new Audio(fetched.get(endUrl) ?? endUrl)
        endTrack.volume = 0.75
      }
      play(endTrack, onCleanup)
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
