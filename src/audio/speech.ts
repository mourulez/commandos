// The commandos' voices for the engine: the game's rules (voices.ts) over Web Audio.

import { linesOf, Voices, type VoiceType } from './voices'
import { WebVoicePlayer } from './webVoicePlayer'

export interface Speech {
  /** `unit` (a commando called `name`) says its next line of `type`, if nobody is talking. */
  say(unit: string, name: string, type: VoiceType): void
  /** Loads the lines of these commandos (by name), so they can be said at once. */
  prepare(names: readonly string[]): void
  /** Stops and frees everything. Idempotent. */
  destroy(): void
}

export function createSpeech(): Speech {
  const player = new WebVoicePlayer()
  // Real time, as the game's timeGetTime: a line lasts the same paused or at any speed.
  const voices = new Voices(player, () => performance.now())
  return {
    say(unit, name, type) {
      voices.say(unit, name, type)
    },
    prepare(names) {
      player.preload(names.flatMap(linesOf))
    },
    destroy() {
      voices.silence()
      player.destroy()
    },
  }
}
