// The commandos' voices and the attached sounds for the engine: the game's rules (voices.ts,
// effects.ts) over Web Audio.

import type { Bus } from '@/bridge/bus'
import { attachedLevel, EFFECTS } from './effects'
import { linesOf, Voices, type VoiceType } from './voices'
import { WebVoicePlayer, type Loop } from './webVoicePlayer'

export interface Speech {
  /** `unit` (a commando called `name`) says its next line of `type`, if nobody is talking. */
  say(unit: string, name: string, type: VoiceType): void
  /** Loads the lines of these commandos (by name), and the effects, so they can be played at once. */
  prepare(names: readonly string[]): Promise<void>
  /**
   * The attached sounds this frame: each one `effect` (a code of EFFECTS) at `volume` on something
   * `id`, at (dx, dy) world units from the listener. Each plays in a loop while it is in the list, and its
   * level follows the distance (FUN_005d7dd0 → FUN_005d7ca0); the ones not in it stop.
   */
  attach(
    sounds: readonly { id: string; effect: string; volume: number; dx: number; dy: number }[],
  ): void
  /**
   * Plays `effect` (a code of EFFECTS) once at `volume`: with no place (FUN_005d6e70), or at (dx,
   * dy) world units from the listener, faded and panned as an attached sound is (FUN_005d8520).
   */
  effect(effect: string, volume: number, at?: { dx: number; dy: number }): void
  /** Stops and frees everything. Idempotent. */
  destroy(): void
}

export function createSpeech(bus: Bus): Speech {
  const player = new WebVoicePlayer()
  const onSounds = (enabled: boolean) => player.setEnabled(enabled)
  bus.on('ui:sounds', onSounds)
  const pause = () => player.setPaused(true)
  const resume = () => player.setPaused(false)
  bus.on('ui:pause', pause)
  bus.on('ui:resume', resume)
  const voices = new Voices(player, () => player.timeMs)
  /** The attached sounds playing, by what they are on. */
  const loops = new Map<string, { effect: string; loop: Loop | null }>()
  return {
    say(unit, name, type) {
      voices.say(unit, name, type)
    },
    prepare(names) {
      return player.preload([
        ...names.flatMap(linesOf),
        ...Object.values(EFFECTS).map((e) => e.file),
      ])
    },
    attach(sounds) {
      const heard = new Set<string>()
      for (const { id, effect, volume: base, dx, dy } of sounds) {
        const def = EFFECTS[effect]
        if (!def) continue
        heard.add(id)
        let entry = loops.get(id)
        if (entry && entry.effect !== effect) {
          entry.loop?.stop()
          entry = undefined
        }
        const { volume, pan } = attachedLevel(base, dx, dy)
        // Not loaded yet: it is tried again on the next frame.
        const loop = entry?.loop ?? player.loop(def.file, volume, pan)
        loop?.setLevel(volume, pan)
        loops.set(id, { effect, loop })
      }
      for (const [id, entry] of loops) {
        if (heard.has(id)) continue
        entry.loop?.stop()
        loops.delete(id)
      }
    },
    effect(effect, volume, at) {
      const def = EFFECTS[effect]
      if (!def) return
      const level = at ? attachedLevel(volume, at.dx, at.dy) : { volume, pan: 0 }
      if (level.volume > 0) player.once(def.file, level.volume, level.pan)
    },
    destroy() {
      bus.off('ui:sounds', onSounds)
      bus.off('ui:pause', pause)
      bus.off('ui:resume', resume)
      voices.silence()
      for (const entry of loops.values()) entry.loop?.stop()
      loops.clear()
      player.destroy()
    },
  }
}
